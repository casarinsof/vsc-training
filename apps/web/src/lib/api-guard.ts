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
