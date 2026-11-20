import { NextResponse } from "next/server";
import { fail, guardCoach, rpcFailure, uuidRe } from "@/lib/api-guard";
import { isIsoDate } from "@/lib/athlete-types";
import { loadWorkout } from "@/lib/calendar-repository";

export async function POST(request: Request) {
  const guard = await guardCoach();
  if (!guard.ok) return guard.response;
  const { supabase, user } = guard;

  const body = (await request.json().catch(() => null)) as {
    athleteId?: unknown;
    date?: unknown;
    title?: unknown;
    templateWorkoutId?: unknown;
  } | null;
  const { athleteId, date, title, templateWorkoutId } = body ?? {};
  if (typeof athleteId !== "string" || !uuidRe.test(athleteId)) return fail("Atleta non valido");
  if (!isIsoDate(date)) return fail("Data non valida");

  let newId: string;
  if (templateWorkoutId !== undefined && templateWorkoutId !== null) {
    if (typeof templateWorkoutId !== "string" || !uuidRe.test(templateWorkoutId)) {
      return fail("Allenamento non valido");
    }
    const { data, error } = await supabase.rpc("add_template_workout", {
      p_workout_id: templateWorkoutId,
      p_athlete_id: athleteId,
      p_date: date
    });
    if (error) return rpcFailure(error, "add template workout");
    const id = Array.isArray(data) ? data[0] : data;
    if (typeof id !== "string") return fail("Operazione non riuscita", 500);
    newId = id;
  } else {
    if (title !== undefined && (typeof title !== "string" || title.length > 200)) return fail("Titolo non valido");
    const { data: last, error: lastError } = await supabase
      .from("athlete_workouts")
      .select("position")
      .eq("athlete_id", athleteId)
      .eq("scheduled_on", date)
      .order("position", { ascending: false })
      .limit(1);
    if (lastError) return rpcFailure(lastError, "workout position");
    const position = last && last.length > 0 ? (last[0].position as number) + 1 : 0;
    const { data, error } = await supabase
      .from("athlete_workouts")
      .insert({
        athlete_id: athleteId,
        coach_id: user.id,
        scheduled_on: date,
        position,
        title: typeof title === "string" ? title.trim() : ""
      })
      .select("id")
      .single();
    if (error) return rpcFailure(error, "workout create");
    newId = data.id as string;
  }

  try {
    const workout = await loadWorkout(supabase, newId);
    if (!workout) return fail("Allenamento non trovato", 404);
    return NextResponse.json({ ok: true, workout }, { status: 201 });
  } catch (e) {
    console.error("[workout create] load failed:", e);
    return fail("Operazione non riuscita", 500);
  }
}
