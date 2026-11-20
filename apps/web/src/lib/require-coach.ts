import "server-only";

import type { SupabaseClient, User } from "@supabase/supabase-js";
import { getServerSupabaseClient, hasSupabaseAuthConfig } from "@/lib/supabase-auth-server";

export type RequireCoachResult =
  | { ok: true; supabase: SupabaseClient; user: User }
  | { ok: false; reason: "not_configured" | "unauthenticated" | "not_coach" };

export async function requireCoach(): Promise<RequireCoachResult> {
  if (!hasSupabaseAuthConfig) return { ok: false, reason: "not_configured" };
  const supabase = await getServerSupabaseClient();
  if (!supabase) return { ok: false, reason: "not_configured" };

  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, reason: "unauthenticated" };

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle<{ role: string }>();

  if (profile?.role !== "coach") return { ok: false, reason: "not_coach" };
  return { ok: true, supabase, user };
}

export function coachFailureResponse(reason: "not_configured" | "unauthenticated" | "not_coach") {
  if (reason === "not_configured") {
    return { body: { ok: false, error: "Configurazione Supabase incompleta" }, status: 503 };
  }
  if (reason === "unauthenticated") {
    return { body: { ok: false, error: "Sessione richiesta" }, status: 401 };
  }
  return { body: { ok: false, error: "Accesso riservato al coach" }, status: 403 };
}
