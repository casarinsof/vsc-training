import { NextResponse } from "next/server";
import { fail, guardCoach, rpcFailure, uuidRe } from "@/lib/api-guard";
import { isIsoDate } from "@/lib/athlete-types";
import { loadWorkoutsByIds } from "@/lib/calendar-repository";

export async function POST(request: Request) {
  const guard = await guardCoach();
  if (!guard.ok) return guard.response;
  const { supabase } = guard;

  const body = (await request.json().catch(() => null)) as { ids?: unknown; targetDate?: unknown } | null;
  const { ids, targetDate } = body ?? {};
  if (
    !Array.isArray(ids) ||
    ids.length === 0 ||
    ids.length > 200 ||
    !ids.every((x) => typeof x === "string" && uuidRe.test(x))
  ) {
    return fail("Seleziona almeno un allenamento");
  }
  if (!isIsoDate(targetDate)) return fail("Data non valida");

  const { data, error } = await supabase.rpc("move_athlete_workouts", {
    p_ids: Array.from(new Set(ids as string[])),
    p_target_date: targetDate
  });
  if (error) return rpcFailure(error, "move workouts");

  try {
    const workouts = await loadWorkoutsByIds(supabase, (data as string[] | null) ?? []);
    return NextResponse.json({ ok: true, workouts });
  } catch (e) {
    console.error("[move] load failed:", e);
    return fail("Operazione non riuscita", 500);
  }
}
