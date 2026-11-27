import { NextResponse } from "next/server";
import { fail, guardCoach } from "@/lib/api-guard";
import { loadInbox } from "@/lib/messages-repository";

export async function GET() {
  const guard = await guardCoach();
  if (!guard.ok) return guard.response;
  try {
    const threads = await loadInbox(guard.supabase, guard.user.id);
    return NextResponse.json({ ok: true, threads });
  } catch (e) {
    console.error("[messages/inbox] failed:", e);
    return fail("Caricamento non riuscito", 500);
  }
}
