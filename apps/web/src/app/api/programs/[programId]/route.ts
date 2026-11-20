import { NextResponse } from "next/server";
import { saveProgramFromEditor } from "@/lib/program-repository";
import { coachFailureResponse, requireCoach } from "@/lib/require-coach";
import type { TrainingProgram } from "@vsc-training/shared";

interface RouteContext {
  params: Promise<{ programId: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireCoach();
  if (!auth.ok) {
    const f = coachFailureResponse(auth.reason);
    return NextResponse.json(f.body, { status: f.status });
  }
  const { supabase, user } = auth;

  const { programId } = await context.params;

  try {
    const body = (await request.json()) as { program?: TrainingProgram };
    const program = body.program;

    if (!program || program.id !== programId) {
      return NextResponse.json({ ok: false, error: "Programma non valido" }, { status: 400 });
    }

    await saveProgramFromEditor(program, { supabase, coachId: user.id });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[program save] failed:", error);
    return NextResponse.json({ ok: false, error: "Errore di sincronizzazione" }, { status: 500 });
  }
}
