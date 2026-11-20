import "server-only";

import { NextResponse } from "next/server";
import { coachFailureResponse, requireCoach } from "@/lib/require-coach";

export async function guardCoach() {
  const auth = await requireCoach();
  if (!auth.ok) {
    const f = coachFailureResponse(auth.reason);
    return { ok: false as const, response: NextResponse.json(f.body, { status: f.status }) };
  }
  return { ok: true as const, supabase: auth.supabase, user: auth.user };
}

export function fail(error: string, status = 400) {
  return NextResponse.json({ ok: false, error }, { status });
}

export const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Map a Postgres/PostgREST error to an HTTP response (28000→401, P0002→404, 22023→400, 42501→403, else 500). */
export function rpcFailure(error: { code?: string; message?: string }, context: string) {
  if (error.code === "P0002") return fail("Elemento non trovato", 404);
  if (error.code === "22023") return fail("Richiesta non valida", 400);
  if (error.code === "28000") return fail("Non autenticato", 401);
  if (error.code === "42501") return fail("Operazione non consentita", 403);
  console.error(`[${context}] failed:`, error);
  return fail("Operazione non riuscita", 500);
}
