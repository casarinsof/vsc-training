"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Play, Trash2, X } from "lucide-react";
import { relativeTime } from "@/lib/athlete-types";

interface Attachment {
  id: string;
  kind: "image" | "video";
  url: string;
  caption: string;
  sizeBytes: number;
  durationSeconds: number | null;
}

interface Comment {
  id: string;
  authorId: string;
  authorName: string;
  fromCoach: boolean;
  body: string;
  createdAt: string;
  attachments: Attachment[];
}

const duration = (s: number | null) => (s === null ? "" : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`);

/** Commenti dell'allenamento con foto e video dell'atleta. */
export function WorkoutComments({
  workoutId,
  athleteName,
  onCounts
}: {
  workoutId: string;
  athleteName: string;
  onCounts: (comments: number, media: number) => void;
}) {
  const [comments, setComments] = useState<Comment[] | null>(null);
  const [error, setError] = useState("");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<Attachment | null>(null);
  const lastRefresh = useRef(0);
  const countsRef = useRef(onCounts);
  countsRef.current = onCounts;

  const load = useCallback(async () => {
    lastRefresh.current = Date.now();
    try {
      const res = await fetch(`/api/athlete-workouts/${workoutId}/comments`, { cache: "no-store" });
      const data = (await res.json()) as { ok?: boolean; error?: string; comments?: Comment[] };
      if (!res.ok || !data.ok) throw new Error(data.error ?? "Non riesco a caricare i commenti.");
      const list = data.comments ?? [];
      setComments(list);
      setError("");
      countsRef.current(list.length, list.reduce((n, c) => n + c.attachments.length, 0));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Non riesco a caricare i commenti.");
    }
  }, [workoutId]);

  useEffect(() => {
    void load();
    const t = window.setInterval(load, 15_000);
    return () => window.clearInterval(t);
  }, [load]);

  // I link firmati scadono dopo un'ora: se un file non si carica, aggiorno l'elenco.
  const onMediaError = () => {
    if (Date.now() - lastRefresh.current > 10_000) void load();
  };

  async function send() {
    const text = body.trim();
    if (!text || sending) return;
    setSending(true);
    setError("");
    try {
      const res = await fetch(`/api/athlete-workouts/${workoutId}/comments`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ body: text })
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error ?? "Invio non riuscito.");
      setBody("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invio non riuscito.");
    } finally {
      setSending(false);
    }
  }

  async function remove(id: string) {
    setConfirmId(null);
    try {
      const res = await fetch(`/api/athlete-workouts/${workoutId}/comments/${id}`, { method: "DELETE" });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error ?? "Eliminazione non riuscita.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Eliminazione non riuscita.");
    }
  }

  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setLightbox(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightbox]);

  return (
    <section className="wc" data-comments aria-label="Commenti">
      <h3>Commenti{comments && comments.length > 0 ? ` (${comments.length})` : ""}</h3>
      {comments === null && !error ? <p className="muted">Carico…</p> : null}
      {comments && comments.length === 0 ? <p className="muted">Nessun commento per ora.</p> : null}
      <ul className="wc-list">
        {comments?.map((c) => (
          <li key={c.id} className={c.fromCoach ? "mine" : ""}>
            <div className="wc-meta">
              <strong>{c.fromCoach ? "Tu" : c.authorName || athleteName}</strong>
              <small>{relativeTime(c.createdAt)}</small>
              {c.fromCoach ? (
                confirmId === c.id ? (
                  <span className="wc-confirm">
                    Eliminare?
                    <button type="button" onClick={() => void remove(c.id)}>Sì</button>
                    <button type="button" onClick={() => setConfirmId(null)}>No</button>
                  </span>
                ) : (
                  <button type="button" className="wc-del" title="Elimina commento" aria-label="Elimina commento" onClick={() => setConfirmId(c.id)}>
                    <Trash2 size={12} />
                  </button>
                )
              ) : null}
            </div>
            {c.body ? <p>{c.body}</p> : null}
            {c.attachments.length > 0 ? (
              <div className="wc-media">
                {c.attachments.map((a) => (
                  <button type="button" key={a.id} className="wc-thumb" onClick={() => setLightbox(a)} aria-label={a.kind === "image" ? "Apri la foto" : "Riproduci il video"}>
                    {a.kind === "image" ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={a.url} alt={a.caption || "Foto dell’atleta"} onError={onMediaError} />
                    ) : (
                      <>
                        <video src={a.url} preload="metadata" muted onError={onMediaError} />
                        <span className="wc-play"><Play size={16} /> {duration(a.durationSeconds)}</span>
                      </>
                    )}
                  </button>
                ))}
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      <div className="wc-composer">
        <textarea
          data-comment-input
          rows={2}
          value={body}
          disabled={sending}
          placeholder={`Rispondi a ${athleteName.split(/\s+/)[0]}…`}
          aria-label="Scrivi un commento"
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void send();
            }
          }}
        />
        <button type="button" className="ci-done" disabled={sending || !body.trim()} onClick={() => void send()}>
          {sending ? "Invio…" : "Invia"}
        </button>
      </div>

      {lightbox ? (
        <div className="modal-backdrop lightbox" role="dialog" aria-modal="true" aria-label="Allegato" onMouseDown={(e) => e.target === e.currentTarget && setLightbox(null)}>
          <button type="button" className="lightbox-close" onClick={() => setLightbox(null)} aria-label="Chiudi"><X size={20} /></button>
          {lightbox.kind === "image" ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={lightbox.url} alt={lightbox.caption || "Foto dell’atleta"} onError={onMediaError} />
          ) : (
            <video src={lightbox.url} controls autoPlay onError={onMediaError} />
          )}
          {lightbox.caption ? <p>{lightbox.caption}</p> : null}
        </div>
      ) : null}
    </section>
  );
}
