import { NextResponse } from "next/server";
import { fail, guardCoach, rpcFailure, uuidRe } from "@/lib/api-guard";
import { isIsoDate } from "@/lib/athlete-types";

type Ctx = { params: Promise<{ athleteId: string }> };

export async function GET(request: Request, context: Ctx) {
  const guard = await guardCoach();
  if (!guard.ok) return guard.response;
  const { athleteId } = await context.params;
  if (!uuidRe.test(athleteId)) return fail("Atleta non valido");

  const params = new URL(request.url).searchParams;
  const title = params.get("title") ?? "";
  const before = params.get("before");
  if (title.trim() === "" || title.length > 200) return fail("Titolo non valido");
  if (!isIsoDate(before)) return fail("Data non valida");

  const { data, error } = await guard.supabase.rpc("exercise_history", {
    p_athlete_id: athleteId,
    p_title: title,
    p_before: before
  });
  if (error) return rpcFailure(error, "exercise history");

  const items = ((data as Record<string, unknown>[] | null) ?? []).map((r) => ({
    workoutId: r.workout_id as string,
    date: r.scheduled_on as string,
    workoutTitle: r.workout_title as string,
    blockTitle: r.block_title as string,
    instructions: r.instructions as string,
    result: r.result as string,
    completed: r.completed as boolean,
    resultAt: (r.result_at as string | null) ?? null
  }));
  return NextResponse.json({ ok: true, items });
}
