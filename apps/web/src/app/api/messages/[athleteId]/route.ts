import { NextResponse } from "next/server";
import { fail, guardCoach, rpcFailure, uuidRe } from "@/lib/api-guard";
import { getConversationId, listMessages, sendMessage } from "@/lib/messages-repository";

type Ctx = { params: Promise<{ athleteId: string }> };

export async function GET(request: Request, context: Ctx) {
  const guard = await guardCoach();
  if (!guard.ok) return guard.response;
  const { supabase, user } = guard;
  const { athleteId } = await context.params;
  if (!uuidRe.test(athleteId)) return fail("Atleta non valido");

  const params = new URL(request.url).searchParams;
  const beforeParam = params.get("before");
  if (beforeParam !== null && Number.isNaN(Date.parse(beforeParam))) return fail("Data non valida");
  const limitParam = params.get("limit");
  let limit = 50;
  if (limitParam !== null) {
    limit = Number(limitParam);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) return fail("Limite non valido");
  }

  const conv = await getConversationId(supabase, athleteId);
  if (conv.error) return rpcFailure(conv.error, "messages/get");
  try {
    const messages = await listMessages(
      supabase,
      user.id,
      conv.id,
      beforeParam ? new Date(beforeParam).toISOString() : null,
      limit,
    );
    return NextResponse.json({ ok: true, conversationId: conv.id, messages });
  } catch (e) {
    console.error("[messages/get] failed:", e);
    return fail("Caricamento non riuscito", 500);
  }
}

export async function POST(request: Request, context: Ctx) {
  const guard = await guardCoach();
  if (!guard.ok) return guard.response;
  const { supabase, user } = guard;
  const { athleteId } = await context.params;
  if (!uuidRe.test(athleteId)) return fail("Atleta non valido");

  const payload = (await request.json().catch(() => null)) as { body?: unknown } | null;
  const text = typeof payload?.body === "string" ? payload.body.trim() : "";
  if (text.length < 1 || text.length > 5000) return fail("Messaggio non valido");

  const conv = await getConversationId(supabase, athleteId);
  if (conv.error) return rpcFailure(conv.error, "messages/post");
  try {
    const message = await sendMessage(supabase, user.id, conv.id, text);
    return NextResponse.json({ ok: true, message });
  } catch (e) {
    console.error("[messages/post] failed:", e);
    return fail("Invio non riuscito", 500);
  }
}
