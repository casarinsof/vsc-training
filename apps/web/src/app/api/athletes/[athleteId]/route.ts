import { NextResponse } from "next/server";
import { fail, guardCoach, uuidRe } from "@/lib/api-guard";
import { editableStatuses } from "@/lib/athlete-types";

export async function PATCH(request: Request, context: { params: Promise<{ athleteId: string }> }) {
  const guard = await guardCoach();
  if (!guard.ok) return guard.response;
  const { supabase, user } = guard;

  const { athleteId } = await context.params;
  if (!uuidRe.test(athleteId)) return fail("Atleta non valido");

  const body = (await request.json().catch(() => null)) as { goal?: unknown; status?: unknown } | null;
  const update: Record<string, string> = {};
  if (body?.goal !== undefined) {
    if (typeof body.goal !== "string" || body.goal.trim().length > 300) return fail("Obiettivo non valido");
    update.goal = body.goal.trim();
  }
  if (body?.status !== undefined) {
    if (typeof body.status !== "string" || !(editableStatuses as string[]).includes(body.status)) {
      return fail("Stato non valido");
    }
    update.status = body.status;
  }
  if (Object.keys(update).length === 0) return fail("Nessuna modifica");

  const { data, error } = await supabase
    .from("coach_athletes")
    .update(update)
    .eq("coach_id", user.id)
    .eq("athlete_id", athleteId)
    .neq("status", "invitato")
    .select("athlete_id");
  if (error) {
    console.error("[athlete update] failed:", error);
    return fail("Salvataggio non riuscito");
  }
  if (!data || data.length === 0) return fail("Atleta non trovato", 404);
  return NextResponse.json({ ok: true });
}
