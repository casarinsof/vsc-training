import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, compliancePct, startOfWeekMonday, type ClientSummary } from "@vsc-training/shared";
import { initials } from "@/lib/athlete-types";
import { loadAgendaFor, loadCoachAthleteNames, type AgendaEntry } from "@/lib/agenda-repository";

type Client = SupabaseClient;

export interface AttentionAthlete {
  athleteId: string;
  name: string;
  initials: string;
  reason: string;
  c7: number | null;
}

export type RecentActivityItem =
  | {
      kind: "session";
      id: string;
      athleteId: string;
      athleteName: string;
      initials: string;
      title: string;
      at: string;
      sessionRpe: number | null;
      feedback: string;
    }
  | {
      kind: "block";
      id: string;
      athleteId: string;
      athleteName: string;
      initials: string;
      title: string;
      workoutTitle: string;
      at: string;
      result: string;
    };

export interface DashboardData {
  today: { scheduled: number; completed: number; entries: AgendaEntry[] };
  week: { from: string; to: string; scheduled: number; completed: number; missed: number };
  avgCompliance30: number | null;
  athletesCount: number;
  invitesPending: number;
  needsAttention: AttentionAthlete[];
  recentActivity: RecentActivityItem[];
  upcomingWithoutProgram: Array<{ athleteId: string; name: string; initials: string }>;
}

const excerpt = (s: string | null | undefined, n = 140) => {
  const t = (s ?? "").trim().replace(/\s+/g, " ");
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

export async function loadDashboard(supabase: Client, coachId: string, today: string): Promise<DashboardData> {
  const weekFrom = startOfWeekMonday(today);
  const weekTo = addDays(weekFrom, 6);
  const rangeFrom = weekFrom < addDays(today, -6) ? weekFrom : addDays(today, -6);
  const rangeTo = weekTo > addDays(today, 7) ? weekTo : addDays(today, 7);
  const since = new Date(Date.now() - 14 * 86_400_000).toISOString();

  const names = await loadCoachAthleteNames(supabase, coachId);
  const ids = [...names.keys()];
  const nameOf = (id: string) => names.get(id) ?? "Atleta senza nome";

  const empty = { data: [] as Record<string, unknown>[], error: null };
  const [todayDays, summaryRes, rangeRes, sessionsRes, blocksRes, invitesRes] = await Promise.all([
    loadAgendaFor(supabase, names, today, today, today),
    ids.length ? supabase.rpc("coach_client_summary", { p_athlete_ids: ids, p_today: today }) : empty,
    ids.length
      ? supabase
          .from("athlete_workouts")
          .select("athlete_id,scheduled_on,completed_at")
          .in("athlete_id", ids)
          .gte("scheduled_on", rangeFrom)
          .lte("scheduled_on", rangeTo)
          .limit(10000)
      : empty,
    ids.length
      ? supabase
          .from("athlete_workouts")
          .select("id,athlete_id,title,completed_at,session_rpe,athlete_feedback")
          .in("athlete_id", ids)
          .gte("completed_at", since)
          .order("completed_at", { ascending: false })
          .limit(10)
      : empty,
    ids.length
      ? supabase
          .from("athlete_workout_blocks")
          .select("id,title,result,result_at,athlete_workouts!inner(title,athlete_id)")
          .in("athlete_workouts.athlete_id", ids)
          .gte("result_at", since)
          .order("result_at", { ascending: false })
          .limit(10)
      : empty,
    supabase
      .from("athlete_invites")
      .select("id", { count: "exact", head: true })
      .eq("coach_id", coachId)
      .eq("status", "pending")
  ]);
  for (const r of [summaryRes, rangeRes, sessionsRes, blocksRes, invitesRes]) if (r.error) throw r.error;

  const summaries = new Map<string, ClientSummary>();
  for (const row of (summaryRes.data ?? []) as Record<string, unknown>[]) {
    const id = row.athlete_id as string;
    summaries.set(id, {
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

  const week = { from: weekFrom, to: weekTo, scheduled: 0, completed: 0, missed: 0 };
  const missed7 = new Map<string, number>();
  const upcomingAthletes = new Set<string>();
  const next7End = addDays(today, 7);
  const last7Start = addDays(today, -6);
  for (const w of (rangeRes.data ?? []) as Record<string, unknown>[]) {
    const id = w.athlete_id as string;
    const on = w.scheduled_on as string;
    const done = Boolean(w.completed_at);
    if (on >= weekFrom && on <= weekTo) {
      week.scheduled += 1;
      if (done) week.completed += 1;
      else if (on < today) week.missed += 1;
    }
    if (on >= last7Start && on < today && !done) missed7.set(id, (missed7.get(id) ?? 0) + 1);
    if (on >= today && on <= next7End) upcomingAthletes.add(id);
  }

  const entries = todayDays[0]?.entries ?? [];

  const pcts: number[] = [];
  for (const s of summaries.values()) {
    const p = compliancePct(s.c30Done, s.c30Sched);
    if (p !== null) pcts.push(p);
  }

  const needsAttention: AttentionAthlete[] = [];
  for (const id of ids) {
    const s = summaries.get(id);
    const c7 = s ? compliancePct(s.c7Done, s.c7Sched) : null;
    const missed = missed7.get(id) ?? 0;
    let reason: string | null = null;
    if (missed >= 2) reason = `${missed} allenamenti saltati negli ultimi 7 giorni`;
    else if (c7 !== null && c7 < 50) reason = `Aderenza ultimi 7 giorni al ${c7}%`;
    else if (s && s.c7Sched > 0 && s.c7Done === 0) reason = "Nessun allenamento completato negli ultimi 7 giorni";
    if (reason) {
      const name = nameOf(id);
      needsAttention.push({ athleteId: id, name, initials: initials(name), reason, c7 });
    }
  }
  needsAttention.sort((a, b) => (a.c7 ?? -1) - (b.c7 ?? -1) || a.name.localeCompare(b.name, "it"));

  const one = <T,>(v: unknown): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null)) as T | null;
  const recentActivity: RecentActivityItem[] = [];
  for (const r of (sessionsRes.data ?? []) as Record<string, unknown>[]) {
    const id = r.athlete_id as string;
    recentActivity.push({
      kind: "session",
      id: `w-${r.id}`,
      athleteId: id,
      athleteName: nameOf(id),
      initials: initials(nameOf(id)),
      title: (r.title as string) || "Workout",
      at: r.completed_at as string,
      sessionRpe: r.session_rpe === null || r.session_rpe === undefined ? null : Number(r.session_rpe),
      feedback: excerpt(r.athlete_feedback as string | null)
    });
  }
  for (const r of (blocksRes.data ?? []) as Record<string, unknown>[]) {
    const w = one<{ title: string; athlete_id: string }>(r.athlete_workouts);
    if (!w) continue;
    recentActivity.push({
      kind: "block",
      id: `b-${r.id}`,
      athleteId: w.athlete_id,
      athleteName: nameOf(w.athlete_id),
      initials: initials(nameOf(w.athlete_id)),
      title: (r.title as string) || "Blocco",
      workoutTitle: w.title,
      at: r.result_at as string,
      result: excerpt(r.result as string | null)
    });
  }
  recentActivity.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());

  const upcomingWithoutProgram = ids
    .filter((id) => !upcomingAthletes.has(id))
    .map((id) => ({ athleteId: id, name: nameOf(id), initials: initials(nameOf(id)) }))
    .sort((a, b) => a.name.localeCompare(b.name, "it"));

  return {
    today: {
      scheduled: entries.length,
      completed: entries.filter((e) => e.status === "completed").length,
      entries
    },
    week,
    avgCompliance30: pcts.length ? Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length) : null,
    athletesCount: ids.length,
    invitesPending: invitesRes.count ?? 0,
    needsAttention,
    recentActivity: recentActivity.slice(0, 10),
    upcomingWithoutProgram
  };
}
