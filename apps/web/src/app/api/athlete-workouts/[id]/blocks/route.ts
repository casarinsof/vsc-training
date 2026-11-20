import { NextResponse } from "next/server";
import { fail, guardCoach, rpcFailure, uuidRe } from "@/lib/api-guard";
import { loadWorkout, parseBlocks } from "@/lib/calendar-repository";

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await guardCoach();
  if (!guard.ok) return guard.response;
  const { supabase } = guard;
  const { id } = await context.params;
  if (!uuidRe.test(id)) return fail("Allenamento non valido");

  const body = (await request.json().catch(() => null)) as { blocks?: unknown } | unknown[] | null;
  const raw = Array.isArray(body) ? body : (body as { blocks?: unknown } | null)?.blocks;
  const blocks = parseBlocks(raw, (s) => uuidRe.test(s));
  if (typeof blocks === "string") return fail(blocks);

  const existing = await supabase
    .from("athlete_workout_blocks")
    .select("id")
    .eq("athlete_workout_id", id);
  if (existing.error) return rpcFailure(existing.error, "blocks load");
  const workout = await supabase.from("athlete_workouts").select("id").eq("id", id).maybeSingle();
  if (workout.error) return rpcFailure(workout.error, "blocks workout");
  if (!workout.data) return fail("Allenamento non trovato", 404);

  const existingIds = new Set((existing.data ?? []).map((r) => r.id as string));
  if (blocks.some((b) => b.id && !existingIds.has(b.id))) return fail("Blocco non valido");
  const keep = new Set(blocks.filter((b) => b.id).map((b) => b.id as string));

  const toDelete = [...existingIds].filter((x) => !keep.has(x));
  if (toDelete.length) {
    const { error } = await supabase.from("athlete_workout_blocks").delete().in("id", toDelete);
    if (error) return rpcFailure(error, "blocks delete");
  }

  for (let i = 0; i < blocks.length; i += 1) {
    const b = blocks[i];
    const fields = {
      position: i,
      title: b.title,
      kind: b.kind,
      instructions: b.instructions,
      rpe: b.rpe,
      notes: b.notes,
      video_url: b.videoUrl
    };
    const { error } = b.id
      ? await supabase.from("athlete_workout_blocks").update(fields).eq("id", b.id)
      : await supabase.from("athlete_workout_blocks").insert({ ...fields, athlete_workout_id: id });
    if (error) return rpcFailure(error, "blocks save");
  }

  const result = await loadWorkout(supabase, id).catch(() => null);
  if (!result) return fail("Operazione non riuscita", 500);
  return NextResponse.json({ ok: true, workout: result });
}
