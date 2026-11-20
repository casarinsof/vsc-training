import { NextResponse } from "next/server";
import { hasSupabaseAuthConfig } from "@/lib/supabase-auth-server";
import { coachFailureResponse, requireCoach } from "@/lib/require-coach";
import { getSupabaseAdminClient, hasSupabaseAdminConfig } from "@/lib/supabase-admin";

interface InvitePayload {
  email?: string;
  fullName?: string;
}

interface InviteRow {
  id: string;
  coach_id: string;
  athlete_email: string;
  athlete_name: string | null;
  status: string;
  created_at: string;
}

function isDuplicateInviteError(code?: string | null, message?: string | null) {
  return code === "23505" || /duplicate key|unique/i.test(message ?? "");
}

function resolveAppOrigin(requestUrl: string) {
  const configuredUrl = process.env.APP_URL?.trim() || process.env.NEXT_PUBLIC_APP_URL?.trim() || "";

  if (!configuredUrl) {
    return new URL(requestUrl).origin;
  }

  try {
    return new URL(configuredUrl).origin;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  if (!hasSupabaseAuthConfig || !hasSupabaseAdminConfig) {
    return NextResponse.json({ ok: false, error: "Configurazione Supabase incompleta" }, { status: 503 });
  }

  const auth = await requireCoach();
  if (!auth.ok) {
    const f = coachFailureResponse(auth.reason);
    return NextResponse.json(f.body, { status: f.status });
  }
  const { supabase, user } = auth;
  const admin = getSupabaseAdminClient();
  if (!admin) {
    return NextResponse.json({ ok: false, error: "Client Supabase non disponibile" }, { status: 503 });
  }

  const payload = (await request.json()) as InvitePayload;
  const email = payload.email?.trim().toLowerCase() ?? "";
  const fullName = payload.fullName?.trim() ?? "";

  if (!email) {
    return NextResponse.json({ ok: false, error: "Email atleta obbligatoria" }, { status: 400 });
  }

  const { data: existingPendingInvite } = await admin
    .from("athlete_invites")
    .select("id,coach_id,athlete_email,athlete_name,status,created_at")
    .eq("coach_id", user.id)
    .eq("athlete_email", email)
    .eq("status", "pending")
    .maybeSingle<InviteRow>();

  let invite = existingPendingInvite ?? null;
  let createdInvite = false;

  if (!invite) {
    const { data: insertedInvite, error: inviteError } = await admin
      .from("athlete_invites")
      .insert({
        coach_id: user.id,
        athlete_email: email,
        athlete_name: fullName || null,
        status: "pending"
      })
      .select("id,coach_id,athlete_email,athlete_name,status,created_at")
      .single<InviteRow>();

    if (inviteError || !insertedInvite) {
      if (isDuplicateInviteError(inviteError?.code, inviteError?.message)) {
        const { data: fallbackInvite } = await admin
          .from("athlete_invites")
          .select("id,coach_id,athlete_email,athlete_name,status,created_at")
          .eq("coach_id", user.id)
          .eq("athlete_email", email)
          .eq("status", "pending")
          .maybeSingle<InviteRow>();
        invite = fallbackInvite ?? null;
      }

      if (!invite) {
        console.error("[invite] insert failed:", inviteError);
        return NextResponse.json({ ok: false, error: "Invito non salvabile" }, { status: 400 });
      }
    } else {
      invite = insertedInvite;
      createdInvite = true;
    }
  }

  if (!invite) {
    return NextResponse.json({ ok: false, error: "Invito non disponibile" }, { status: 500 });
  }

  const appOrigin = resolveAppOrigin(request.url);
  if (!appOrigin) {
    if (createdInvite) {
      await admin.from("athlete_invites").delete().eq("id", invite.id);
    }
    return NextResponse.json(
      { ok: false, error: "Variabile APP_URL non valida" },
      { status: 503 }
    );
  }

  const redirectTo = `${appOrigin}/auth/callback?next=/athlete-setup`;

  const { error: authError } = await admin.auth.admin.inviteUserByEmail(email, {
    redirectTo,
    data: {
      role: "atleta",
      invited_by_coach_id: user.id,
      invite_id: invite.id,
      full_name: fullName || null
    }
  });

  if (authError) {
    const message = authError.message.toLowerCase();
    const alreadyKnownUser =
      message.includes("already") || message.includes("registered") || message.includes("exists");

    if (alreadyKnownUser) {
      const { error: resendError } = await supabase.auth.signInWithOtp({
        email,
        options: {
          emailRedirectTo: redirectTo,
          shouldCreateUser: true,
          data: {
            role: "atleta",
            invited_by_coach_id: user.id,
            invite_id: invite.id,
            full_name: fullName || null
          }
        }
      });

      if (resendError) {
        console.error("[invite] resend failed:", resendError);
        return NextResponse.json({ ok: false, error: "Reinvio invito non riuscito" }, { status: 400 });
      }

      return NextResponse.json(
        {
          ok: true,
          invite,
          warning: "Invito già pending: link reinviato via email."
        },
        { status: 200 }
      );
    }

    if (createdInvite) {
      await admin.from("athlete_invites").delete().eq("id", invite.id);
    }
    console.error("[invite] inviteUserByEmail failed:", authError);
    return NextResponse.json({ ok: false, error: "Invio invito non riuscito" }, { status: 400 });
  }

  return NextResponse.json({ ok: true, invite });
}
