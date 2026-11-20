import { NextResponse } from "next/server";
import { coachFailureResponse, requireCoach } from "@/lib/require-coach";

interface RouteContext {
  params: Promise<{ inviteId: string }>;
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireCoach();
  if (!auth.ok) {
    const f = coachFailureResponse(auth.reason);
    return NextResponse.json(f.body, { status: f.status });
  }
  const { supabase, user } = auth;

  const { inviteId } = await context.params;
  if (!inviteId) {
    return NextResponse.json({ ok: false, error: "Invito non valido" }, { status: 400 });
  }

  const { error } = await supabase
    .from("athlete_invites")
    .delete()
    .eq("id", inviteId)
    .eq("coach_id", user.id)
    .eq("status", "pending");

  if (error) {
    console.error("[invite delete] failed:", error);
    return NextResponse.json({ ok: false, error: "Revoca invito non riuscita" }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
