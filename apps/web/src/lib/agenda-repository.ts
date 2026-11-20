import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, workoutStatus, type AthleteWorkout, type CalendarStatus } from "@vsc-training/shared";
import { initials } from "@/lib/athlete-types";
import { mapWorkout, WORKOUT_SELECT } from "@/lib/calendar-repository";

type Client = SupabaseClient;

export interface AgendaEntry {
  athleteId: string;
  athleteName: string;
  initials: string;
  workout: AthleteWorkout;
  status: CalendarStatus;
}

export interface AgendaDay {
  date: string;
  entries: AgendaEntry[];
}

export async function loadCoachAthleteNames(
  supabase: Client,
  coachId: string
): Promise<Map<string, string>> {
  const { data: links, error } = await supabase
    .from("coach_athletes")
    .select("athlete_id")
    .eq("coach_id", coachId)
    .neq("status", "invitato");
  if (error) throw error;
  const ids = (links ?? []).map((l) => l.athlete_id as string);
  const names = new Map<string, string>();
  if (ids.length === 0) return names;
  const { data: profiles, error: pErr } = await supabase.from("profiles").select("id,full_name").in("id", ids);
  if (pErr) throw pErr;
  for (const id of ids) names.set(id, "Atleta senza nome");
  for (const p of profiles ?? []) if (p.full_name) names.set(p.id as string, p.full_name as string);
  return names;
}

export async function loadAgenda(
  supabase: Client,
  coachId: string,
  from: string,
  to: string,
  today: string
): Promise<AgendaDay[]> {
  const names = await loadCoachAthleteNames(supabase, coachId);
  return loadAgendaFor(supabase, names, from, to, today);
}

export async function loadAgendaFor(
  supabase: Client,
  names: Map<string, string>,
  from: string,
  to: string,
  today: string
): Promise<AgendaDay[]> {
  const days: AgendaDay[] = [];
  for (let d = from, i = 0; d <= to && i < 31; d = addDays(d, 1), i += 1) days.push({ date: d, entries: [] });
  if (names.size === 0) return days;

  const { data, error } = await supabase
    .from("athlete_workouts")
    .select(WORKOUT_SELECT)
    .in("athlete_id", [...names.keys()])
    .gte("scheduled_on", from)
    .lte("scheduled_on", to)
    .limit(5000);
  if (error) throw error;

  const byDate = new Map(days.map((d) => [d.date, d]));
  for (const row of (data ?? []) as Record<string, unknown>[]) {
    const workout = mapWorkout(row);
    const day = byDate.get(workout.scheduledOn);
    if (!day) continue;
    const name = names.get(workout.athleteId) ?? "Atleta senza nome";
    day.entries.push({
      athleteId: workout.athleteId,
      athleteName: name,
      initials: initials(name),
      workout,
      status: workoutStatus(workout, today)
    });
  }
  for (const day of days) {
    day.entries.sort(
      (a, b) =>
        a.athleteName.localeCompare(b.athleteName, "it") ||
        a.workout.position - b.workout.position ||
        a.workout.id.localeCompare(b.workout.id)
    );
  }
  return days;
}
