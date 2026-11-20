import { NextResponse } from "next/server";
import { addDays } from "@vsc-training/shared";
import { fail, guardCoach } from "@/lib/api-guard";
import { loadAgenda } from "@/lib/agenda-repository";
import { isIsoDate, todayInRome } from "@/lib/athlete-types";

export async function GET(request: Request) {
  const guard = await guardCoach();
  if (!guard.ok) return guard.response;
  const { supabase, user } = guard;

  const params = new URL(request.url).searchParams;
  const from = params.get("from");
  const to = params.get("to");
  const todayParam = params.get("today");
  if (!isIsoDate(from) || !isIsoDate(to) || to < from) return fail("Intervallo non valido");
  if (addDays(from, 30) < to) return fail("Intervallo troppo ampio (max 31 giorni)");
  if (todayParam !== null && !isIsoDate(todayParam)) return fail("Data non valida");

  try {
    const days = await loadAgenda(supabase, user.id, from, to, todayParam ?? todayInRome());
    return NextResponse.json({ ok: true, days });
  } catch (e) {
    console.error("[agenda] failed:", e);
    return fail("Caricamento non riuscito", 500);
  }
}
