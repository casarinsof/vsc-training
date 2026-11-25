import { NextResponse } from "next/server";
import { fail, guardCoach, rpcFailure, uuidRe } from "@/lib/api-guard";

export async function POST(request: Request) {
  const guard = await guardCoach();
  if (!guard.ok) return guard.response;

  const body = (await request.json().catch(() => null)) as { ids?: unknown; name?: unknown } | null;
  const { ids, name } = body ?? {};
  if (
    !Array.isArray(ids) ||
    ids.length === 0 ||
    ids.length > 200 ||
    !ids.every((x) => typeof x === "string" && uuidRe.test(x))
  ) {
    return fail("Seleziona almeno un allenamento");
  }
  if (typeof name !== "string" || name.trim() === "" || name.length > 200) return fail("Nome non valido");

  const { data, error } = await guard.supabase.rpc("create_program_from_workouts", {
    p_ids: Array.from(new Set(ids as string[])),
    p_name: name.trim()
  });
  if (error) return rpcFailure(error, "program from workouts");
  return NextResponse.json({ ok: true, programId: data as string, programName: name.trim() }, { status: 201 });
}
