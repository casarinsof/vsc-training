import { NextResponse } from "next/server";
import { fail, guardCoach } from "@/lib/api-guard";
import { loadLibrary } from "@/lib/calendar-repository";

export async function GET() {
  const guard = await guardCoach();
  if (!guard.ok) return guard.response;
  try {
    const programs = await loadLibrary(guard.supabase, guard.user.id);
    return NextResponse.json({ ok: true, programs });
  } catch (e) {
    console.error("[library] failed:", e);
    return fail("Caricamento non riuscito", 500);
  }
}
