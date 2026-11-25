import { NextResponse } from "next/server";
import { fail, guardCoach, rpcFailure, uuidRe } from "@/lib/api-guard";
import { loadWorkoutsByIds } from "@/lib/calendar-repository";

export async function POST(request: Request) {
  const guard = await guardCoach();
  if (!guard.ok) return guard.response;
  const { supabase } = guard;

  const body = (await request.json().catch(() => null)) as { ids?: unknown; confirm?: unknown } | null;
  const { ids, confirm } = body ?? {};
  if (
    !Array.isArray(ids) ||
    ids.length === 0 ||
    ids.length > 200 ||
    !ids.every((x) => typeof x === "string" && uuidRe.test(x))
  ) {
    return fail("Seleziona almeno un allenamento");
  }
  const unique = Array.from(new Set(ids as string[]));

  let existing;
  try {
    existing = await loadWorkoutsByIds(supabase, unique);
  } catch (e) {
    console.error("[bulk-delete] load failed:", e);
    return fail("Operazione non riuscita", 500);
  }
  if (existing.length !== unique.length) return fail("Allenamento non trovato", 404);

  const loggedCount = existing.filter((w) => !!w.completedAt || w.blocks.some((b) => b.resultAt)).length;
  if (loggedCount > 0 && confirm !== true) {
    return NextResponse.json(
      {
        ok: false,
        error: "Alcuni allenamenti contengono risultati registrati dall’atleta. Conferma l’eliminazione.",
        loggedCount
      },
      { status: 409 }
    );
  }

  const { data, error } = await supabase.from("athlete_workouts").delete().in("id", unique).select("id");
  if (error) return rpcFailure(error, "bulk delete");
  return NextResponse.json({ ok: true, deleted: data?.length ?? 0 });
}
