import { NextResponse } from "next/server";
import { fail, guardCoach, rpcFailure, uuidRe } from "@/lib/api-guard";
import { createComment, loadComments } from "@/lib/comments-repository";

type Ctx = { params: Promise<{ id: string }> };

// RLS: the coach only sees athlete_workouts of linked athletes, so a missing row means 404.
async function workoutVisible(supabase: Parameters<typeof loadComments>[0], id: string) {
  const { data, error } = await supabase.from("athlete_workouts").select("id").eq("id", id).maybeSingle();
  return { found: !!data, error };
}

export async function GET(_request: Request, context: Ctx) {
  const guard = await guardCoach();
  if (!guard.ok) return guard.response;
  const { id } = await context.params;
  if (!uuidRe.test(id)) return fail("Allenamento non valido");
  try {
    const w = await workoutVisible(guard.supabase, id);
    if (w.error) return rpcFailure(w.error, "comments get");
    if (!w.found) return fail("Allenamento non trovato", 404);
    return NextResponse.json({ ok: true, comments: await loadComments(guard.supabase, id) });
  } catch (e) {
    return rpcFailure(e as { code?: string }, "comments get");
  }
}

export async function POST(request: Request, context: Ctx) {
  const guard = await guardCoach();
  if (!guard.ok) return guard.response;
  const { id } = await context.params;
  if (!uuidRe.test(id)) return fail("Allenamento non valido");
  const payload = (await request.json().catch(() => null)) as { body?: unknown } | null;
  const text = typeof payload?.body === "string" ? payload.body.trim() : "";
  if (text.length < 1 || text.length > 2000) return fail("Commento non valido (1-2000 caratteri)");
  try {
    const w = await workoutVisible(guard.supabase, id);
    if (w.error) return rpcFailure(w.error, "comments post");
    if (!w.found) return fail("Allenamento non trovato", 404);
    const comment = await createComment(guard.supabase, id, guard.user.id, text);
    return NextResponse.json({ ok: true, comment }, { status: 201 });
  } catch (e) {
    return rpcFailure(e as { code?: string }, "comments post");
  }
}
