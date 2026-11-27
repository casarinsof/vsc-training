import { NextResponse } from "next/server";
import { fail, guardCoach, rpcFailure, uuidRe } from "@/lib/api-guard";
import { getConversationId, markRead } from "@/lib/messages-repository";

export async function POST(_request: Request, context: { params: Promise<{ athleteId: string }> }) {
  const guard = await guardCoach();
  if (!guard.ok) return guard.response;
  const { athleteId } = await context.params;
  if (!uuidRe.test(athleteId)) return fail("Atleta non valido");

  const conv = await getConversationId(guard.supabase, athleteId);
  if (conv.error) return rpcFailure(conv.error, "messages/read");
  const res = await markRead(guard.supabase, conv.id);
  if (res.error) return rpcFailure(res.error, "messages/read");
  return NextResponse.json({ ok: true, updated: res.updated });
}
