import { NextResponse } from "next/server";
import { fail, guardCoach, rpcFailure, uuidRe } from "@/lib/api-guard";
import { isIsoDate } from "@/lib/athlete-types";
import { loadWorkout } from "@/lib/calendar-repository";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Ctx) {
  const guard = await guardCoach();
  if (!guard.ok) return guard.response;
  const { id } = await context.params;
  if (!uuidRe.test(id)) return fail("Allenamento non valido");

  const body = (await request.json().catch(() => null)) as {
    title?: unknown;
    description?: unknown;
    scheduledOn?: unknown;
    position?: unknown;
    warmup?: unknown;
    cooldown?: unknown;
  } | null;
  const update: Record<string, unknown> = {};
  if (body?.title !== undefined) {
    if (typeof body.title !== "string" || body.title.length > 200) return fail("Titolo non valido");
    update.title = body.title.trim();
  }
  if (body?.description !== undefined) {
    if (typeof body.description !== "string" || body.description.length > 5000) return fail("Descrizione non valida");
    update.description = body.description;
  }
  for (const [key, label] of [["warmup", "Riscaldamento"], ["cooldown", "Defaticamento"]] as const) {
    const v = body?.[key];
    if (v !== undefined) {
      if (typeof v !== "string" || v.length > 5000) return fail(`${label} non valido`);
      update[key] = v;
    }
  }
  if (body?.scheduledOn !== undefined) {
    if (!isIsoDate(body.scheduledOn)) return fail("Data non valida");
    update.scheduled_on = body.scheduledOn;
  }
  if (body?.position !== undefined) {
    if (typeof body.position !== "number" || !Number.isInteger(body.position) || body.position < 0) {
      return fail("Posizione non valida");
    }
    update.position = body.position;
  }
  if (Object.keys(update).length === 0) return fail("Nessuna modifica");
  update.updated_at = new Date().toISOString();

  const { data, error } = await guard.supabase.from("athlete_workouts").update(update).eq("id", id).select("id");
  if (error) return rpcFailure(error, "workout update");
  if (!data || data.length === 0) return fail("Allenamento non trovato", 404);

  const workout = await loadWorkout(guard.supabase, id).catch(() => null);
  return NextResponse.json({ ok: true, workout });
}

export async function DELETE(request: Request, context: Ctx) {
  const guard = await guardCoach();
  if (!guard.ok) return guard.response;
  const { id } = await context.params;
  if (!uuidRe.test(id)) return fail("Allenamento non valido");

  const existing = await loadWorkout(guard.supabase, id).catch(() => undefined);
  if (existing === undefined) return fail("Operazione non riuscita", 500);
  if (!existing) return fail("Allenamento non trovato", 404);

  const hasResults = !!existing.completedAt || existing.blocks.some((b) => b.resultAt);
  if (hasResults && new URL(request.url).searchParams.get("confirm") !== "1") {
    return fail("L’allenamento contiene risultati registrati dall’atleta. Conferma l’eliminazione.", 409);
  }

  const { error } = await guard.supabase.from("athlete_workouts").delete().eq("id", id);
  if (error) return rpcFailure(error, "workout delete");
  return NextResponse.json({ ok: true });
}
