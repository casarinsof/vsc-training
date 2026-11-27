import { NextResponse } from "next/server";
import { fail, guardCoach } from "@/lib/api-guard";
import { unreadCount } from "@/lib/messages-repository";

export async function GET() {
  const guard = await guardCoach();
  if (!guard.ok) return guard.response;
  try {
    return NextResponse.json({ ok: true, count: await unreadCount(guard.supabase) });
  } catch (e) {
    console.error("[messages/unread-count] failed:", e);
    return fail("Caricamento non riuscito", 500);
  }
}
