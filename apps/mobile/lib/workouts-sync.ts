import { exerciseSearchTokens, isoDate, matchesExerciseQuery } from "@vsc-training/shared";
import type { AthleteWorkout, AthleteWorkoutBlock, BlockKind } from "@vsc-training/shared";
import { supabase } from "./supabase";

interface BlockRow {
  id: string;
  position: number;
  title: string | null;
  kind: string | null;
  instructions: string | null;
  rpe: number | null;
  notes: string | null;
  video_url: string | null;
  result: string | null;
  completed: boolean | null;
  result_at: string | null;
}

interface WorkoutRow {
  id: string;
  athlete_id: string;
  coach_id: string;
  scheduled_on: string;
  position: number;
  title: string | null;
  description: string | null;
  assignment_id: string | null;
  source_program_id: string | null;
  source_workout_id: string | null;
  started_at: string | null;
  completed_at: string | null;
  session_rpe: number | string | null;
  athlete_feedback: string | null;
  warmup?: string | null;
  cooldown?: string | null;
  duration_minutes: number | null;
  created_at: string;
  athlete_workout_blocks: BlockRow[] | null;
}

const SELECT =
  "id,athlete_id,coach_id,scheduled_on,position,title,description,assignment_id,source_program_id,source_workout_id,started_at,completed_at,session_rpe,athlete_feedback,warmup,cooldown,duration_minutes,created_at," +
  "athlete_workout_blocks(id,position,title,kind,instructions,rpe,notes,video_url,result,completed,result_at)";

const kinds: BlockKind[] = ["single", "superset", "circuit"];

function client() {
  if (!supabase) throw new Error("Connessione non configurata.");
  return supabase;
}

function mapBlock(b: BlockRow): AthleteWorkoutBlock {
  return {
    id: b.id,
    position: b.position,
    title: b.title ?? "",
    kind: kinds.includes(b.kind as BlockKind) ? (b.kind as BlockKind) : "single",
    instructions: b.instructions ?? "",
    rpe: b.rpe ?? null,
    notes: b.notes ?? "",
    videoUrl: b.video_url || null,
    result: b.result ?? "",
    completed: Boolean(b.completed),
    resultAt: b.result_at ?? null
  };
}

function mapWorkout(r: WorkoutRow): AthleteWorkout {
  return {
    id: r.id,
    athleteId: r.athlete_id,
    coachId: r.coach_id,
    scheduledOn: r.scheduled_on,
    position: r.position,
    title: r.title ?? "",
    description: r.description ?? "",
    assignmentId: r.assignment_id,
    sourceProgramId: r.source_program_id,
    sourceWorkoutId: r.source_workout_id,
    startedAt: r.started_at,
    completedAt: r.completed_at,
    sessionRpe: r.session_rpe === null ? null : Number(r.session_rpe),
    athleteFeedback: r.athlete_feedback ?? "",
    warmup: r.warmup ?? "",
    cooldown: r.cooldown ?? "",
    durationMinutes: r.duration_minutes,
    blocks: [...(r.athlete_workout_blocks ?? [])].sort((a, b) => a.position - b.position).map(mapBlock)
  };
}

export async function listWorkouts(fromIso: string, toIso: string): Promise<AthleteWorkout[]> {
  const { data, error } = await client()
    .from("athlete_workouts")
    .select(SELECT)
    .gte("scheduled_on", fromIso)
    .lte("scheduled_on", toIso)
    .order("scheduled_on", { ascending: true })
    .order("position", { ascending: true })
    .order("created_at", { ascending: true })
    .returns<WorkoutRow[]>();
  if (error) throw new Error(error.message);
  return (data ?? []).map(mapWorkout);
}

export async function getWorkout(id: string): Promise<AthleteWorkout | null> {
  const { data, error } = await client()
    .from("athlete_workouts")
    .select(SELECT)
    .eq("id", id)
    .maybeSingle<WorkoutRow>();
  if (error) throw new Error(error.message);
  return data ? mapWorkout(data) : null;
}

export async function saveBlockResult(blockId: string, result: string, completed: boolean): Promise<void> {
  const { error } = await client().rpc("save_block_result", {
    p_block_id: blockId,
    p_result: result,
    p_completed: completed
  });
  if (error) throw new Error(error.message);
}

export async function completeWorkout(
  id: string,
  rpe: number | null,
  feedback: string,
  durationMinutes: number | null
): Promise<void> {
  const { error } = await client().rpc("complete_workout", {
    p_id: id,
    p_rpe: rpe,
    p_feedback: feedback,
    p_duration: durationMinutes
  });
  if (error) throw new Error(error.message);
}

export async function reopenWorkout(id: string): Promise<void> {
  const { error } = await client().rpc("reopen_workout", { p_id: id });
  if (error) throw new Error(error.message);
}

export interface ExerciseHistoryEntry {
  blockId: string;
  workoutId: string;
  scheduledOn: string;
  workoutTitle: string;
  title: string;
  instructions: string;
  result: string;
  completed: boolean;
}

interface HistoryRow {
  id: string;
  title: string;
  instructions: string | null;
  result: string | null;
  completed: boolean;
  athlete_workouts: { id: string; scheduled_on: string; title: string; athlete_id: string };
}

export async function listExerciseHistory(query: string, excludeBlockId?: string): Promise<ExerciseHistoryEntry[]> {
  const tokens = exerciseSearchTokens(query);
  if (tokens.length === 0) return [];
  const db = client();
  const { data: auth } = await db.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) throw new Error("Non autenticato.");
  let q = db
    .from("athlete_workout_blocks")
    .select("id,title,instructions,result,completed,athlete_workouts!inner(id,scheduled_on,title,athlete_id)")
    .eq("athlete_workouts.athlete_id", uid)
    .lte("athlete_workouts.scheduled_on", isoDate(new Date()))
    .neq("result", "");
  if (excludeBlockId) q = q.neq("id", excludeBlockId);
  for (const t of tokens) q = q.ilike("title", `%${t.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
  const { data, error } = await q.limit(200).returns<HistoryRow[]>();
  if (error) throw new Error(error.message);
  return (data ?? [])
    .filter((r) => matchesExerciseQuery(r.title, query))
    .map((r) => ({
      blockId: r.id,
      workoutId: r.athlete_workouts.id,
      scheduledOn: r.athlete_workouts.scheduled_on,
      workoutTitle: r.athlete_workouts.title,
      title: r.title,
      instructions: r.instructions ?? "",
      result: r.result ?? "",
      completed: r.completed
    }))
    .sort((a, b) => b.scheduledOn.localeCompare(a.scheduledOn))
    .slice(0, 30);
}
