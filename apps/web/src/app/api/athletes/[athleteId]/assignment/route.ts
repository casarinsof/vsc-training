import { NextResponse } from "next/server";
import { fail, guardCoach, uuidRe } from "@/lib/api-guard";
import { isIsoDate } from "@/lib/athlete-types";

type Ctx = { params: Promise<{ athleteId: string }> };

export async function PATCH(request: Request, context: Ctx) {
  const guard = await guardCoach();
  if (!guard.ok) return guard.response;
  const { athleteId } = await context.params;
  if (!uuidRe.test(athleteId)) return fail("Atleta non valido");
  const body = (await request.json().catch(() => null)) as { startsOn?: unknown } | null;
  if (!isIsoDate(body?.startsOn)) return fail("Data di inizio non valida");

  const { data, error } = await guard.supabase.rpc("update_assignment_start", {
    p_athlete_id: athleteId,
    p_starts_on: body.startsOn
  });
  if (error) {
    console.error("[assignment date] failed:", error);
    return fail("Modifica non riuscita");
  }
  if (!data) return fail("Nessun programma attivo", 404);
  return NextResponse.json({ ok: true });
}

export async function DELETE(_request: Request, context: Ctx) {
  const guard = await guardCoach();
  if (!guard.ok) return guard.response;
  const { athleteId } = await context.params;
  if (!uuidRe.test(athleteId)) return fail("Atleta non valido");

  const { data, error } = await guard.supabase.rpc("end_assignment", { p_athlete_id: athleteId });
  if (error) {
    console.error("[assignment end] failed:", error);
    return fail("Operazione non riuscita");
  }
  if (!data) return fail("Nessun programma attivo", 404);
  return NextResponse.json({ ok: true });
}
