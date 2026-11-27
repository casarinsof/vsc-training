import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

export interface CommentAttachment {
  id: string;
  kind: "image" | "video";
  url: string | null;
  caption: string | null;
  sizeBytes: number | null;
  durationSeconds: number | null;
}

export interface WorkoutComment {
  id: string;
  authorId: string;
  authorName: string;
  fromCoach: boolean;
  body: string;
  createdAt: string;
  attachments: CommentAttachment[];
}

type Row = Record<string, unknown>;
const COLS = "id,author_id,body,created_at,media_attachments(id,kind,storage_path,caption,size_bytes,duration_seconds,created_at)";

async function mapComments(supabase: SupabaseClient, rows: Row[]): Promise<WorkoutComment[]> {
  const authorIds = [...new Set(rows.map((r) => r.author_id as string))];
  const names = new Map<string, { name: string; coach: boolean }>();
  if (authorIds.length) {
    const { data } = await supabase.from("profiles").select("id,full_name,role").in("id", authorIds);
    for (const p of (data ?? []) as Row[]) {
      names.set(p.id as string, { name: p.full_name as string, coach: p.role === "coach" });
    }
  }
  const out: WorkoutComment[] = [];
  for (const r of rows) {
    const media = ((r.media_attachments as Row[] | null) ?? [])
      .slice()
      .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
    const attachments: CommentAttachment[] = [];
    for (const m of media) {
      const { data } = await supabase.storage.from("athlete-media").createSignedUrl(m.storage_path as string, 3600);
      attachments.push({
        id: m.id as string,
        kind: m.kind as "image" | "video",
        url: data?.signedUrl ?? null,
        caption: (m.caption as string | null) ?? null,
        sizeBytes: (m.size_bytes as number | null) ?? null,
        durationSeconds: (m.duration_seconds as number | null) ?? null
      });
    }
    const a = names.get(r.author_id as string);
    out.push({
      id: r.id as string,
      authorId: r.author_id as string,
      authorName: a?.name ?? "",
      fromCoach: a?.coach ?? false,
      body: r.body as string,
      createdAt: r.created_at as string,
      attachments
    });
  }
  return out;
}

export async function loadComments(supabase: SupabaseClient, athleteWorkoutId: string): Promise<WorkoutComment[]> {
  const { data, error } = await supabase
    .from("workout_comments")
    .select(COLS)
    .eq("athlete_workout_id", athleteWorkoutId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return mapComments(supabase, (data ?? []) as unknown as Row[]);
}

export async function createComment(
  supabase: SupabaseClient,
  athleteWorkoutId: string,
  authorId: string,
  body: string
): Promise<WorkoutComment> {
  const { data, error } = await supabase
    .from("workout_comments")
    .insert({ athlete_workout_id: athleteWorkoutId, author_id: authorId, body })
    .select(COLS)
    .single();
  if (error) throw error;
  return (await mapComments(supabase, [data as unknown as Row]))[0];
}

/** Returns true when a row owned by the author was deleted. */
export async function deleteOwnComment(
  supabase: SupabaseClient,
  athleteWorkoutId: string,
  commentId: string,
  authorId: string
): Promise<boolean> {
  const { data, error } = await supabase
    .from("workout_comments")
    .delete()
    .eq("id", commentId)
    .eq("athlete_workout_id", athleteWorkoutId)
    .eq("author_id", authorId)
    .select("id");
  if (error) throw error;
  return (data ?? []).length > 0;
}
