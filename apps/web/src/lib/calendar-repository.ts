import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { AthleteWorkout, AthleteWorkoutBlock, BlockKind } from "@vsc-training/shared";

type Client = SupabaseClient;

export const blockKinds: BlockKind[] = ["single", "superset", "circuit"];

const BLOCK_COLS =
  "id,position,title,kind,instructions,rpe,notes,video_url,result,completed,result_at,created_at";
const WORKOUT_COLS =
  "id,athlete_id,coach_id,scheduled_on,position,title,description,warmup,cooldown,assignment_id,source_program_id,source_workout_id,started_at,completed_at,session_rpe,athlete_feedback,duration_minutes,created_at";
export const WORKOUT_SELECT = `${WORKOUT_COLS},athlete_workout_blocks(${BLOCK_COLS})`;

type Row = Record<string, unknown>;

export function mapBlock(r: Row): AthleteWorkoutBlock {
  return {
    id: r.id as string,
    position: r.position as number,
    title: r.title as string,
    kind: r.kind as BlockKind,
    instructions: r.instructions as string,
    rpe: (r.rpe as number | null) ?? null,
    notes: r.notes as string,
    videoUrl: (r.video_url as string | null) ?? null,
    result: r.result as string,
    completed: r.completed as boolean,
    resultAt: (r.result_at as string | null) ?? null
  };
}

export function mapWorkout(r: Row): AthleteWorkout {
  const blocks = ((r.athlete_workout_blocks as Row[] | null) ?? [])
    .slice()
    .sort(
      (a, b) =>
        (a.position as number) - (b.position as number) ||
        String(a.created_at).localeCompare(String(b.created_at))
    )
    .map(mapBlock);
  return {
    id: r.id as string,
    athleteId: r.athlete_id as string,
    coachId: r.coach_id as string,
    scheduledOn: r.scheduled_on as string,
    position: r.position as number,
    title: r.title as string,
    description: r.description as string,
    warmup: (r.warmup as string | null) ?? "",
    cooldown: (r.cooldown as string | null) ?? "",
    assignmentId: (r.assignment_id as string | null) ?? null,
    sourceProgramId: (r.source_program_id as string | null) ?? null,
    sourceWorkoutId: (r.source_workout_id as string | null) ?? null,
    startedAt: (r.started_at as string | null) ?? null,
    completedAt: (r.completed_at as string | null) ?? null,
    sessionRpe: r.session_rpe === null || r.session_rpe === undefined ? null : Number(r.session_rpe),
    athleteFeedback: r.athlete_feedback as string,
    durationMinutes: (r.duration_minutes as number | null) ?? null,
    blocks
  };
}

function sortWorkoutRows(rows: Row[]): Row[] {
  return rows.slice().sort(
    (a, b) =>
      String(a.scheduled_on).localeCompare(String(b.scheduled_on)) ||
      (a.position as number) - (b.position as number) ||
      String(a.created_at).localeCompare(String(b.created_at))
  );
}

export async function loadCalendar(
  supabase: Client,
  athleteId: string,
  from: string,
  to: string
): Promise<AthleteWorkout[]> {
  const { data, error } = await supabase
    .from("athlete_workouts")
    .select(WORKOUT_SELECT)
    .eq("athlete_id", athleteId)
    .gte("scheduled_on", from)
    .lte("scheduled_on", to)
    .order("scheduled_on")
    .order("position")
    .order("created_at");
  if (error) throw error;
  const workouts = sortWorkoutRows((data ?? []) as Row[]).map(mapWorkout);
  await attachCommentCounts(supabase, workouts);
  return workouts;
}

/** One aggregated query per range: fills commentCount / mediaCount. */
async function attachCommentCounts(supabase: Client, workouts: AthleteWorkout[]): Promise<void> {
  if (workouts.length === 0) return;
  const { data, error } = await supabase
    .from("workout_comments")
    .select("athlete_workout_id,media_attachments(id)")
    .in("athlete_workout_id", workouts.map((w) => w.id));
  if (error) throw error;
  const counts = new Map<string, { c: number; m: number }>();
  for (const r of (data ?? []) as unknown as Row[]) {
    const k = r.athlete_workout_id as string;
    const e = counts.get(k) ?? { c: 0, m: 0 };
    e.c += 1;
    e.m += ((r.media_attachments as unknown[] | null) ?? []).length;
    counts.set(k, e);
  }
  for (const w of workouts) {
    const e = counts.get(w.id);
    w.commentCount = e?.c ?? 0;
    w.mediaCount = e?.m ?? 0;
  }
}

export async function loadWorkoutsByIds(supabase: Client, ids: string[]): Promise<AthleteWorkout[]> {
  if (ids.length === 0) return [];
  const { data, error } = await supabase.from("athlete_workouts").select(WORKOUT_SELECT).in("id", ids);
  if (error) throw error;
  return sortWorkoutRows((data ?? []) as Row[]).map(mapWorkout);
}

export async function loadWorkout(supabase: Client, id: string): Promise<AthleteWorkout | null> {
  return (await loadWorkoutsByIds(supabase, [id]))[0] ?? null;
}

export interface LibraryProgram {
  programId: string;
  programName: string;
  workouts: { id: string; title: string; weekNumber: number; dayNumber: number; blockCount: number }[];
}

export async function loadLibrary(supabase: Client, coachId: string): Promise<LibraryProgram[]> {
  const { data, error } = await supabase
    .from("programs")
    .select("id,name,workouts(id,title,week_number,day_number,sort_order,workout_blocks(id))")
    .eq("coach_id", coachId)
    .order("name");
  if (error) throw error;
  return ((data ?? []) as unknown as Row[])
    .map((p) => ({
      programId: p.id as string,
      programName: p.name as string,
      workouts: ((p.workouts as Row[] | null) ?? [])
        .slice()
        .sort(
          (a, b) =>
            (a.week_number as number) - (b.week_number as number) ||
            (a.day_number as number) - (b.day_number as number) ||
            (a.sort_order as number) - (b.sort_order as number)
        )
        .map((w) => ({
          id: w.id as string,
          title: w.title as string,
          weekNumber: w.week_number as number,
          dayNumber: w.day_number as number,
          blockCount: ((w.workout_blocks as unknown[] | null) ?? []).length
        }))
    }))
    .filter((p) => p.workouts.length > 0);
}

export interface BlockInput {
  id?: string;
  title: string;
  kind: BlockKind;
  instructions: string;
  rpe: number | null;
  notes: string;
  videoUrl: string | null;
}

/** Returns parsed blocks or an error message. */
export function parseBlocks(value: unknown, isUuid: (s: string) => boolean): BlockInput[] | string {
  if (!Array.isArray(value) || value.length > 100) return "Blocchi non validi";
  const out: BlockInput[] = [];
  const seen = new Set<string>();
  for (const raw of value) {
    if (!raw || typeof raw !== "object") return "Blocco non valido";
    const b = raw as Record<string, unknown>;
    if (b.id !== undefined && b.id !== null) {
      if (typeof b.id !== "string" || !isUuid(b.id) || seen.has(b.id)) return "Blocco non valido";
      seen.add(b.id);
    }
    if (typeof b.title !== "string" || b.title.length > 200) return "Titolo blocco non valido";
    if (typeof b.kind !== "string" || !(blockKinds as string[]).includes(b.kind)) return "Tipo blocco non valido";
    const instructions = b.instructions ?? "";
    const notes = b.notes ?? "";
    if (typeof instructions !== "string" || instructions.length > 5000) return "Istruzioni non valide";
    if (typeof notes !== "string" || notes.length > 5000) return "Note non valide";
    let rpe: number | null = null;
    if (b.rpe !== null && b.rpe !== undefined && b.rpe !== "") {
      if (typeof b.rpe !== "number" || !Number.isInteger(b.rpe) || b.rpe < 1 || b.rpe > 10) return "RPE non valido";
      rpe = b.rpe;
    }
    let videoUrl: string | null = null;
    if (b.videoUrl !== null && b.videoUrl !== undefined && b.videoUrl !== "") {
      if (typeof b.videoUrl !== "string" || b.videoUrl.length > 2000) return "Video non valido";
      videoUrl = b.videoUrl;
    }
    out.push({
      id: (b.id as string | undefined) ?? undefined,
      title: b.title,
      kind: b.kind as BlockKind,
      instructions,
      rpe,
      notes,
      videoUrl
    });
  }
  return out;
}
