import { NextResponse } from "next/server";
import { fail, guardCoach, rpcFailure, uuidRe } from "@/lib/api-guard";
import { isIsoDate } from "@/lib/athlete-types";

export async function POST(request: Request) {
  const guard = await guardCoach();
  if (!guard.ok) return guard.response;
  const { supabase } = guard;

  const body = (await request.json().catch(() => null)) as {
    programId?: unknown;
    athleteIds?: unknown;
    startsOn?: unknown;
    today?: unknown;
  } | null;
  const { programId, athleteIds, startsOn, today } = body ?? {};

  if (typeof programId !== "string" || !uuidRe.test(programId)) return fail("Programma non valido");
  if (
    !Array.isArray(athleteIds) ||
    athleteIds.length === 0 ||
    athleteIds.length > 100 ||
    !athleteIds.every((id) => typeof id === "string" && uuidRe.test(id))
  ) {
    return fail("Seleziona almeno un atleta");
  }
  if (!isIsoDate(startsOn)) return fail("Data di inizio non valida");
  if (!isIsoDate(today)) return fail("Data odierna non valida");

  const ids = Array.from(new Set(athleteIds as string[]));
  const { data: created, error } = await supabase.rpc("assign_program", {
    p_program_id: programId,
    p_athlete_ids: ids,
    p_starts_on: startsOn,
    p_today: today
  });
  if (error) return rpcFailure(error, "assign");

  const count = Array.isArray(created) ? created.length : ids.length;
  return NextResponse.json({ ok: true, count });
}
