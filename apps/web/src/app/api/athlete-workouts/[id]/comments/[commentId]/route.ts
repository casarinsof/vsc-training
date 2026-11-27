import { NextResponse } from "next/server";
import { fail, guardCoach, rpcFailure, uuidRe } from "@/lib/api-guard";
import { deleteOwnComment } from "@/lib/comments-repository";

type Ctx = { params: Promise<{ id: string; commentId: string }> };

export async function DELETE(_request: Request, context: Ctx) {
  const guard = await guardCoach();
  if (!guard.ok) return guard.response;
  const { id, commentId } = await context.params;
  if (!uuidRe.test(id) || !uuidRe.test(commentId)) return fail("Richiesta non valida");
  try {
    const ok = await deleteOwnComment(guard.supabase, id, commentId, guard.user.id);
    if (!ok) return fail("Commento non trovato", 404);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return rpcFailure(e as { code?: string }, "comments delete");
  }
}
