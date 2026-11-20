import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { compliancePct, type ClientSummary } from "@vsc-training/shared";
import {
  isoDate,
  todayInRome,
  type ActiveAssignment,
  type ActivityItem,
  type AthleteOption,
  type AthleteStatus,
  type ProgramOption,
  type RosterAthlete
} from "@/lib/athlete-types";

type Client = SupabaseClient;

function lastSevenDays(): string[] {
  const days: string[] = [];
  const now = new Date();
  for (let i = 6; i >= 0; i -= 1) {
    days.push(isoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - i)));
  }
  return days;
}

function localDay(value: string): string {
  return isoDate(new Date(value));
}

export async function loadRoster(
  supabase: Client,
  coachId: string,
  today: string = todayInRome()
): Promise<RosterAthlete[]> {
  const { data: links, error } = await supabase
    .from("coach_athletes")
    .select("athlete_id,status,goal,created_at")
    .eq("coach_id", coachId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  if (!links || links.length === 0) return [];

  const ids = links.map((link) => link.athlete_id as string);
  const since = new Date(Date.now() - 7 * 86_400_000).toISOString();

  const [profiles, assignments, summaryRes, recentLogs] = await Promise.all([
    supabase.from("profiles").select("id,full_name,avatar_url").in("id", ids),
    supabase
      .from("program_assignments")
      .select("athlete_id,programs(name)")
      .in("athlete_id", ids)
      .eq("active", true),
    supabase.rpc("coach_client_summary", { p_athlete_ids: ids, p_today: today }),
    supabase
      .from("athlete_workouts")
      .select("athlete_id,completed_at")
      .in("athlete_id", ids)
      .not("completed_at", "is", null)
      .gte("completed_at", since)
  ]);
  for (const result of [profiles, assignments, summaryRes, recentLogs]) {
    if (result.error) throw result.error;
  }

  const profileById = new Map((profiles.data ?? []).map((p) => [p.id as string, p]));
  const programByAthlete = new Map<string, string>();
  for (const row of assignments.data ?? []) {
    const program = row.programs as unknown as { name: string } | { name: string }[] | null;
    const name = Array.isArray(program) ? program[0]?.name : program?.name;
    if (name) programByAthlete.set(row.athlete_id as string, name);
  }

  const summaryById = new Map<string, ClientSummary>();
  for (const row of (summaryRes.data ?? []) as Record<string, unknown>[]) {
    const id = row.athlete_id as string;
    summaryById.set(id, {
      athleteId: id,
      c7Done: Number(row.c7_done),
      c7Sched: Number(row.c7_sched),
      c30Done: Number(row.c30_done),
      c30Sched: Number(row.c30_sched),
      c90Done: Number(row.c90_done),
      c90Sched: Number(row.c90_sched),
      nextDue: (row.next_due as string | null) ?? null,
      lastCompletedAt: (row.last_completed_at as string | null) ?? null
    });
  }

  const days = lastSevenDays();
  const activeDays = new Map<string, Set<string>>();
  const mark = (id: string, at: string | null) => {
    if (!at) return;
    if (!activeDays.has(id)) activeDays.set(id, new Set());
    activeDays.get(id)!.add(localDay(at));
  };
  for (const row of recentLogs.data ?? []) mark(row.athlete_id as string, row.completed_at as string);

  return links.map((link) => {
    const id = link.athlete_id as string;
    const profile = profileById.get(id);
    const sum = summaryById.get(id);
    return {
      id,
      name: (profile?.full_name as string) || "Atleta senza nome",
      avatarUrl: (profile?.avatar_url as string | null) ?? null,
      goal: (link.goal as string | null) ?? "",
      status: link.status as AthleteStatus,
      programName: programByAthlete.get(id) ?? null,
      lastActivity: sum?.lastCompletedAt ?? null,
      lastCompletedAt: sum?.lastCompletedAt ?? null,
      nextDue: sum?.nextDue ?? null,
      compliance: {
        d7: sum ? compliancePct(sum.c7Done, sum.c7Sched) : null,
        d30: sum ? compliancePct(sum.c30Done, sum.c30Sched) : null,
        d90: sum ? compliancePct(sum.c90Done, sum.c90Sched) : null
      },
      week: days.map((day) => activeDays.get(id)?.has(day) ?? false)
    };
  });
}

export async function loadAssignmentOptions(
  supabase: Client,
  coachId: string
): Promise<{ programs: ProgramOption[]; athletes: AthleteOption[] }> {
  const [programs, links] = await Promise.all([
    supabase
      .from("programs")
      .select("id,name,duration_weeks")
      .eq("coach_id", coachId)
      .order("name"),
    supabase
      .from("coach_athletes")
      .select("athlete_id,status")
      .eq("coach_id", coachId)
      .neq("status", "invitato")
  ]);
  for (const result of [programs, links]) if (result.error) throw result.error;

  const ids = (links.data ?? []).map((l) => l.athlete_id as string);
  const profiles = ids.length
    ? await supabase.from("profiles").select("id,full_name").in("id", ids)
    : { data: [], error: null };
  if (profiles.error) throw profiles.error;
  const active = ids.length
    ? await supabase.from("program_assignments").select("athlete_id").in("athlete_id", ids).eq("active", true)
    : { data: [], error: null };
  if (active.error) throw active.error;
  const activeSet = new Set((active.data ?? []).map((a) => a.athlete_id as string));

  return {
    programs: (programs.data ?? []).map((p) => ({
      id: p.id as string,
      name: p.name as string,
      durationWeeks: (p.duration_weeks as number) ?? 0
    })),
    athletes: (profiles.data ?? [])
      .map((p) => ({
        id: p.id as string,
        name: (p.full_name as string) || "Atleta senza nome",
        hasActive: activeSet.has(p.id as string)
      }))
      .sort((a, b) => a.name.localeCompare(b.name, "it"))
  };
}

/** Atleti del coach con un programma attivo, raggruppati per id programma. */
export async function loadProgramAthletes(
  supabase: Client,
  coachId: string
): Promise<Record<string, Array<{ id: string; name: string }>>> {
  const links = await supabase.from("coach_athletes").select("athlete_id").eq("coach_id", coachId).neq("status", "invitato");
  if (links.error) throw links.error;
  const ids = (links.data ?? []).map((l) => l.athlete_id as string);
  if (ids.length === 0) return {};
  const [assignments, profiles] = await Promise.all([
    supabase.from("program_assignments").select("athlete_id,program_id").in("athlete_id", ids).eq("active", true),
    supabase.from("profiles").select("id,full_name").in("id", ids)
  ]);
  if (assignments.error) throw assignments.error;
  if (profiles.error) throw profiles.error;
  const names = new Map((profiles.data ?? []).map((p) => [p.id as string, (p.full_name as string) || "Atleta senza nome"]));
  const result: Record<string, Array<{ id: string; name: string }>> = {};
  for (const row of assignments.data ?? []) {
    const programId = row.program_id as string;
    const id = row.athlete_id as string;
    (result[programId] ??= []).push({ id, name: names.get(id) ?? "Atleta senza nome" });
  }
  for (const list of Object.values(result)) list.sort((a, b) => a.name.localeCompare(b.name, "it"));
  return result;
}

export interface AthleteDetailData {
  id: string;
  name: string;
  email: string | null;
  avatarUrl: string | null;
  goal: string;
  status: AthleteStatus;
  assignment: ActiveAssignment | null;
  activity: ActivityItem[];
  options: { programs: ProgramOption[]; athletes: AthleteOption[] };
}

export async function loadAthleteDetail(
  supabase: Client,
  coachId: string,
  athleteId: string
): Promise<AthleteDetailData | null> {
  const { data: link, error } = await supabase
    .from("coach_athletes")
    .select("status,goal")
    .eq("coach_id", coachId)
    .eq("athlete_id", athleteId)
    .maybeSingle();
  if (error) throw error;
  if (!link) return null;

  const [profile, invite, assignment, blocks, logs, options] = await Promise.all([
    supabase.from("profiles").select("full_name,avatar_url").eq("id", athleteId).maybeSingle(),
    supabase
      .from("athlete_invites")
      .select("athlete_email")
      .eq("coach_id", coachId)
      .eq("athlete_id", athleteId)
      .limit(1)
      .maybeSingle(),
    supabase
      .from("program_assignments")
      .select("id,program_id,starts_on,programs(name,duration_weeks)")
      .eq("athlete_id", athleteId)
      .eq("active", true)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("athlete_workout_blocks")
      .select("id,title,result,result_at,athlete_workouts!inner(title,athlete_id)")
      .eq("athlete_workouts.athlete_id", athleteId)
      .not("result_at", "is", null)
      .order("result_at", { ascending: false })
      .limit(30),
    supabase
      .from("athlete_workouts")
      .select("id,title,completed_at,session_rpe,athlete_feedback,duration_minutes")
      .eq("athlete_id", athleteId)
      .not("completed_at", "is", null)
      .order("completed_at", { ascending: false })
      .limit(30),
    loadAssignmentOptions(supabase, coachId)
  ]);
  for (const result of [profile, assignment, blocks, logs]) if (result.error) throw result.error;

  const one = <T,>(value: unknown): T | null =>
    (Array.isArray(value) ? (value[0] ?? null) : (value ?? null)) as T | null;

  let active: ActiveAssignment | null = null;
  if (assignment.data) {
    const program = one<{ name: string; duration_weeks: number }>(assignment.data.programs);
    active = {
      id: assignment.data.id as string,
      programId: assignment.data.program_id as string,
      programName: program?.name ?? "Programma",
      durationWeeks: program?.duration_weeks ?? 0,
      startsOn: assignment.data.starts_on as string
    };
  }

  const activity: ActivityItem[] = [];
  for (const row of blocks.data ?? []) {
    const workout = one<{ title: string }>(row.athlete_workouts);
    activity.push({
      id: `b-${row.id}`,
      kind: "blocco",
      at: row.result_at as string,
      title: (row.title as string) || "Blocco",
      subtitle: workout?.title ?? "",
      text: (row.result as string) ?? "",
      rpe: null
    });
  }
  for (const row of logs.data ?? []) {
    const minutes = row.duration_minutes as number | null;
    activity.push({
      id: `w-${row.id}`,
      kind: "workout",
      at: row.completed_at as string,
      title: (row.title as string) || "Workout",
      subtitle: minutes ? `${minutes} min` : "Workout completato",
      text: (row.athlete_feedback as string | null) ?? "",
      rpe: row.session_rpe === null ? null : Number(row.session_rpe)
    });
  }
  activity.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());

  return {
    id: athleteId,
    name: (profile.data?.full_name as string) || "Atleta senza nome",
    email: (invite.data?.athlete_email as string | undefined) ?? null,
    avatarUrl: (profile.data?.avatar_url as string | null) ?? null,
    goal: (link.goal as string | null) ?? "",
    status: link.status as AthleteStatus,
    assignment: active,
    activity: activity.slice(0, 40),
    options
  };
}
