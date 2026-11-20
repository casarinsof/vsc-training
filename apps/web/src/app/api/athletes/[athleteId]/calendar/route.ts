import { NextResponse } from "next/server";
import { addDays } from "@vsc-training/shared";
import { fail, guardCoach, uuidRe } from "@/lib/api-guard";
import { isIsoDate } from "@/lib/athlete-types";
import { loadCalendar } from "@/lib/calendar-repository";

export async function GET(request: Request, context: { params: Promise<{ athleteId: string }> }) {
  const guard = await guardCoach();
  if (!guard.ok) return guard.response;
  const { supabase, user } = guard;

  const { athleteId } = await context.params;
  if (!uuidRe.test(athleteId)) return fail("Atleta non valido");
  const params = new URL(request.url).searchParams;
  const from = params.get("from");
  const to = params.get("to");
  if (!isIsoDate(from) || !isIsoDate(to) || to < from) return fail("Intervallo non valido");
  if (addDays(from, 62) < to) return fail("Intervallo troppo ampio (max 62 giorni)");

  const { data: link, error: linkError } = await supabase
    .from("coach_athletes")
    .select("athlete_id")
    .eq("coach_id", user.id)
    .eq("athlete_id", athleteId)
    .maybeSingle();
  if (linkError) {
    console.error("[calendar] link failed:", linkError);
    return fail("Caricamento non riuscito", 500);
  }
  if (!link) return fail("Atleta non trovato", 404);

  try {
    const workouts = await loadCalendar(supabase, athleteId, from, to);
    return NextResponse.json({ ok: true, workouts });
  } catch (e) {
    console.error("[calendar] failed:", e);
    return fail("Caricamento non riuscito", 500);
  }
}
