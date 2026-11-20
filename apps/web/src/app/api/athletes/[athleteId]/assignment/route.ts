import { NextResponse } from "next/server";
import { fail, guardCoach, uuidRe } from "@/lib/api-guard";
import { isIsoDate, isoDate } from "@/lib/athlete-types";

type Ctx = { params: Promise<{ athleteId: string }> };

export async function PATCH(request: Request, context: Ctx) {
  const guard = await guardCoach();
  if (!guard.ok) return guard.response;
  const { athleteId } = await context.params;
  if (!uuidRe.test(athleteId)) return fail("Atleta non valido");
  const body = (await request.json().catch(() => null)) as { startsOn?: unknown } | null;
  if (!isIsoDate(body?.startsOn)) return fail("Data di inizio non valida");

  const { data, error } = await guard.supabase
    .from("program_assignments")
    .update({ starts_on: body.startsOn })
    .eq("athlete_id", athleteId)
    .eq("active", true)
    .select("id");
  if (error) {
    console.error("[assignment date] failed:", error);
    return fail("Modifica non riuscita");
  }
  if (!data || data.length === 0) return fail("Nessun programma attivo", 404);
  return NextResponse.json({ ok: true });
}

export async function DELETE(_request: Request, context: Ctx) {
  const guard = await guardCoach();
  if (!guard.ok) return guard.response;
  const { athleteId } = await context.params;
  if (!uuidRe.test(athleteId)) return fail("Atleta non valido");

  const { data, error } = await guard.supabase
    .from("program_assignments")
    .update({ active: false, ends_on: isoDate(new Date()) })
    .eq("athlete_id", athleteId)
    .eq("active", true)
    .select("id");
  if (error) {
    console.error("[assignment end] failed:", error);
    return fail("Operazione non riuscita");
  }
  if (!data || data.length === 0) return fail("Nessun programma attivo", 404);
  return NextResponse.json({ ok: true });
}
