import { NextResponse } from "next/server";
import { fail, guardCoach, rpcFailure, uuidRe } from "@/lib/api-guard";
import { isIsoDate } from "@/lib/athlete-types";

type Ctx = { params: Promise<{ athleteId: string }> };

export async function DELETE(request: Request, context: Ctx) {
  const guard = await guardCoach();
  if (!guard.ok) return guard.response;
  const { athleteId } = await context.params;
  if (!uuidRe.test(athleteId)) return fail("Atleta non valido");

  const body = (await request.json().catch(() => null)) as { today?: unknown } | null;
  const today = body?.today ?? new URL(request.url).searchParams.get("today");
  if (!isIsoDate(today)) return fail("Data odierna non valida");

  const { error } = await guard.supabase.rpc("end_assignment", {
    p_athlete_id: athleteId,
    p_today: today
  });
  if (error) return rpcFailure(error, "assignment end");
  return NextResponse.json({ ok: true });
}
