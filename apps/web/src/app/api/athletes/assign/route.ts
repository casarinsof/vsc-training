import { NextResponse } from "next/server";
import { fail, guardCoach, uuidRe } from "@/lib/api-guard";
import { isIsoDate } from "@/lib/athlete-types";

export async function POST(request: Request) {
  const guard = await guardCoach();
  if (!guard.ok) return guard.response;
  const { supabase } = guard;

  const body = (await request.json().catch(() => null)) as {
    programId?: unknown;
    athleteIds?: unknown;
    startsOn?: unknown;
  } | null;
  const programId = body?.programId;
  const athleteIds = body?.athleteIds;
  const startsOn = body?.startsOn;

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

  const ids = Array.from(new Set(athleteIds as string[]));

  const { data: created, error } = await supabase.rpc("assign_program", {
    p_program_id: programId,
    p_athlete_ids: ids,
    p_starts_on: startsOn
  });
  if (error) {
    if (error.code === "P0002") return fail("Programma non trovato", 404);
    if (error.code === "22023") return fail("Atleta non valido");
    console.error("[assign] rpc failed:", error);
    return fail("Assegnazione non riuscita", 500);
  }

  return NextResponse.json({ ok: true, count: (created as unknown[] | null)?.length ?? 0 });
}
