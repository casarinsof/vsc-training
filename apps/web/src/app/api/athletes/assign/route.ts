import { NextResponse } from "next/server";
import { fail, guardCoach, uuidRe } from "@/lib/api-guard";
import { isIsoDate, isoDate } from "@/lib/athlete-types";

export async function POST(request: Request) {
  const guard = await guardCoach();
  if (!guard.ok) return guard.response;
  const { supabase, user } = guard;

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

  const { data: program } = await supabase
    .from("programs")
    .select("id")
    .eq("id", programId)
    .eq("coach_id", user.id)
    .maybeSingle();
  if (!program) return fail("Programma non trovato", 404);

  const { data: links } = await supabase
    .from("coach_athletes")
    .select("athlete_id")
    .eq("coach_id", user.id)
    .in("athlete_id", ids);
  if ((links ?? []).length !== ids.length) return fail("Atleta non valido");

  const { data: created, error } = await supabase
    .from("program_assignments")
    .insert(ids.map((athlete_id) => ({ program_id: programId, athlete_id, starts_on: startsOn, active: true })))
    .select("id,athlete_id");
  if (error || !created) {
    console.error("[assign] insert failed:", error);
    return fail("Assegnazione non riuscita");
  }

  const { error: closeError } = await supabase
    .from("program_assignments")
    .update({ active: false, ends_on: isoDate(new Date()) })
    .in("athlete_id", ids)
    .eq("active", true)
    .not("id", "in", `(${created.map((row) => row.id).join(",")})`);
  if (closeError) {
    console.error("[assign] deactivate previous failed:", closeError);
    return fail("Assegnazione salvata, ma il programma precedente è ancora attivo. Riprova.", 500);
  }

  return NextResponse.json({ ok: true, count: created.length });
}
