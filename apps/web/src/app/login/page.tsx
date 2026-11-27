"use client";

import { BrandLogo } from "@/components/BrandLogo";
import { useEffect, useState } from "react";
import { getBrowserSupabaseClient } from "@/lib/supabase-auth-browser";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [message, setMessage] = useState<string>("");
  const [password, setPassword] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("error") === "not_coach") {
      setStatus("error");
      setMessage(
        "Accesso riservato al coach. Se sei un atleta, usa l'app mobile VSC Training."
      );
    }
  }, []);

  async function handlePasswordLogin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus("sending");
    setMessage("");
    const supabase = getBrowserSupabaseClient();
    if (!supabase) {
      setStatus("error");
      setMessage("Configurazione Supabase mancante: verifica le variabili env.");
      return;
    }
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      setStatus("error");
      setMessage("Email o password non corretti.");
      return;
    }
    const next = new URLSearchParams(window.location.search).get("next");
    window.location.assign(next && next.startsWith("/") && !next.startsWith("//") ? next : "/programmi");
  }

  async function handleLogin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus("sending");
    setMessage("");

    const supabase = getBrowserSupabaseClient();
    if (!supabase) {
      setStatus("error");
      setMessage("Configurazione Supabase mancante: verifica le variabili env.");
      return;
    }

    const redirectTo = `${window.location.origin}/auth/callback?next=/programmi`;
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: redirectTo, shouldCreateUser: false }
    });

    if (error) {
      setStatus("error");
      setMessage("Invio link non riuscito. Controlla l'email e riprova.");
      return;
    }

    setStatus("sent");
    setMessage("Link inviato. Apri la tua email per completare l'accesso.");
  }

  return (
    <main className="content" style={{ maxWidth: 560, paddingTop: 80 }}>
      <section className="panel" style={{ padding: 24 }}>
        <BrandLogo variant="full" width={200} />
        <h1 style={{ marginTop: 8 }}>Accesso Coach</h1>
        <p className="muted" style={{ marginTop: 6 }}>
          Accedi con email e password, oppure ricevi un link via email.
        </p>

        <form onSubmit={handlePasswordLogin} style={{ marginTop: 18, display: "grid", gap: 10 }}>
          <input
            type="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="coach@esempio.com"
            className="program-desc-input"
            style={{ borderColor: "var(--border)", background: "var(--surface)", padding: "10px 12px" }}
          />
          <input
            type="password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Password"
            autoComplete="current-password"
            className="program-desc-input"
            style={{ borderColor: "var(--border)", background: "var(--surface)", padding: "10px 12px" }}
          />
          <button type="submit" className="primary-button" disabled={status === "sending"}>
            {status === "sending" ? "Accesso..." : "Accedi"}
          </button>
        </form>

        <p className="muted" style={{ marginTop: 18 }}>Oppure usa il link via email (solo account esistenti).</p>
        <form onSubmit={handleLogin} style={{ marginTop: 18, display: "grid", gap: 10 }}>
          <button type="submit" className="secondary-button" disabled={status === "sending"}>
            {status === "sending" ? "Invio..." : "Invia link di accesso"}
          </button>
        </form>

        {message ? (
          <p className="muted" style={{ marginTop: 12, color: status === "error" ? "var(--danger)" : undefined }}>
            {message}
          </p>
        ) : null}
      </section>
    </main>
  );
}
