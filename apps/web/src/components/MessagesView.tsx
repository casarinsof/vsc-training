"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, Send } from "lucide-react";

interface Thread {
  athleteId: string;
  athleteName: string;
  initials: string;
  conversationId: string | null;
  lastBody: string | null;
  lastAt: string | null;
  lastFromCoach: boolean;
  unread: number;
}

interface Message {
  id: string;
  body: string;
  senderId: string;
  fromCoach: boolean;
  createdAt: string;
  readAt: string | null;
}

const PAGE = 50;

const notifyChanged = () => window.dispatchEvent(new Event("vsc-messages-changed"));

async function getJson<T>(url: string): Promise<T & { ok?: boolean; error?: string }> {
  const res = await fetch(url, { cache: "no-store" });
  return (await res.json()) as T & { ok?: boolean; error?: string };
}

function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function dayLabel(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (sameDay(d, now)) return "Oggi";
  if (sameDay(d, yesterday)) return "Ieri";
  const text = d.toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" });
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const timeLabel = (iso: string) => new Date(iso).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });

function shortWhen(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const now = new Date();
  if (sameDay(d, now)) return timeLabel(iso);
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (sameDay(d, yesterday)) return "Ieri";
  return d.toLocaleDateString("it-IT", { day: "numeric", month: "short" });
}

function merge(current: Message[], incoming: Message[]): Message[] {
  const map = new Map(current.map((m) => [m.id, m]));
  for (const m of incoming) map.set(m.id, m);
  return [...map.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

/** Messaggi del coach: elenco conversazioni a sinistra, chat a destra. */
export function MessagesView({ initialAthleteId }: { initialAthleteId?: string }) {
  const router = useRouter();
  const [threads, setThreads] = useState<Thread[] | null>(null);
  const [inboxError, setInboxError] = useState("");
  const [selectedId, setSelectedId] = useState<string | undefined>(initialAthleteId);
  const [query, setQuery] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [loadingThread, setLoadingThread] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const listRef = useRef<HTMLDivElement>(null);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const stickBottom = useRef(true);
  const prevHeight = useRef<number | null>(null);
  const selectedRef = useRef(selectedId);
  selectedRef.current = selectedId;

  const loadInbox = useCallback(async () => {
    try {
      const data = await getJson<{ threads: Thread[] }>("/api/messages/inbox");
      if (!data.ok) throw new Error(data.error ?? "Non riesco a caricare i messaggi.");
      setThreads(data.threads);
      setInboxError("");
    } catch (err) {
      setInboxError(err instanceof Error ? err.message : "Non riesco a caricare i messaggi.");
    }
  }, []);

  useEffect(() => {
    void loadInbox();
    const t = window.setInterval(loadInbox, 15_000);
    return () => window.clearInterval(t);
  }, [loadInbox]);

  const markRead = useCallback(async (athleteId: string) => {
    try {
      await fetch(`/api/messages/${athleteId}/read`, { method: "POST" });
      setThreads((cur) => cur?.map((t) => (t.athleteId === athleteId ? { ...t, unread: 0 } : t)) ?? cur);
      notifyChanged();
    } catch {
      /* ritenta con il prossimo aggiornamento */
    }
  }, []);

  // Apertura di una conversazione
  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;
    setMessages([]);
    setHasMore(false);
    setError("");
    setLoadingThread(true);
    stickBottom.current = true;
    getJson<{ messages: Message[] }>(`/api/messages/${selectedId}?limit=${PAGE}`)
      .then((data) => {
        if (cancelled) return;
        if (!data.ok) throw new Error(data.error ?? "Non riesco a caricare la conversazione.");
        setMessages(data.messages);
        setHasMore(data.messages.length >= PAGE);
        if (data.messages.some((m) => !m.fromCoach && !m.readAt)) void markRead(selectedId);
      })
      .catch((err) => !cancelled && setError(err instanceof Error ? err.message : "Non riesco a caricare la conversazione."))
      .finally(() => !cancelled && setLoadingThread(false));
    return () => {
      cancelled = true;
    };
  }, [selectedId, markRead]);

  // Aggiornamento ogni 5 secondi della conversazione aperta
  useEffect(() => {
    if (!selectedId) return;
    const t = window.setInterval(async () => {
      const id = selectedRef.current;
      if (!id) return;
      try {
        const data = await getJson<{ messages: Message[] }>(`/api/messages/${id}?limit=${PAGE}`);
        if (!data.ok || selectedRef.current !== id) return;
        setMessages((cur) => (cur.length === merge(cur, data.messages).length && !data.messages.some((m) => cur.find((c) => c.id === m.id)?.readAt !== m.readAt) ? cur : merge(cur, data.messages)));
        if (data.messages.some((m) => !m.fromCoach && !m.readAt)) void markRead(id);
      } catch {
        /* ignora errori temporanei */
      }
    }, 5_000);
    return () => window.clearInterval(t);
  }, [selectedId, markRead]);

  // Scorrimento: in fondo per i messaggi nuovi, fermo quando si caricano quelli vecchi
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    if (prevHeight.current !== null) {
      el.scrollTop += el.scrollHeight - prevHeight.current;
      prevHeight.current = null;
    } else if (stickBottom.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages]);

  async function loadOlder() {
    if (!selectedId || loadingOlder || !hasMore || messages.length === 0) return;
    setLoadingOlder(true);
    try {
      const data = await getJson<{ messages: Message[] }>(
        `/api/messages/${selectedId}?limit=${PAGE}&before=${encodeURIComponent(messages[0].createdAt)}`
      );
      if (!data.ok) throw new Error(data.error);
      prevHeight.current = listRef.current?.scrollHeight ?? null;
      setHasMore(data.messages.length >= PAGE);
      setMessages((cur) => merge(cur, data.messages));
    } catch {
      setError("Non riesco a caricare i messaggi precedenti.");
    } finally {
      setLoadingOlder(false);
    }
  }

  function onScroll() {
    const el = listRef.current;
    if (!el) return;
    stickBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (el.scrollTop < 60) void loadOlder();
  }

  function select(id: string) {
    setSelectedId(id);
    router.replace(`/messaggi?atleta=${id}`, { scroll: false });
  }

  useLayoutEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [body]);

  async function send() {
    const text = body.trim();
    if (!text || !selectedId || sending) return;
    setSending(true);
    setError("");
    try {
      const res = await fetch(`/api/messages/${selectedId}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ body: text })
      });
      const data = (await res.json()) as { ok?: boolean; error?: string; message?: Message };
      if (!res.ok || !data.ok || !data.message) throw new Error(data.error ?? "Invio non riuscito.");
      stickBottom.current = true;
      setMessages((cur) => merge(cur, [data.message!]));
      setBody("");
      void loadInbox();
      notifyChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invio non riuscito.");
    } finally {
      setSending(false);
      areaRef.current?.focus();
    }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (threads ?? []).filter((t) => !q || t.athleteName.toLowerCase().includes(q));
  }, [threads, query]);

  const current = threads?.find((t) => t.athleteId === selectedId);
  const firstName = current?.athleteName.split(/\s+/)[0] ?? "l’atleta";
  const lastCoachIdx = messages.reduce((acc, m, i) => (m.fromCoach ? i : acc), -1);

  return (
    <div className="msg-page">
      <aside className="msg-list" aria-label="Conversazioni">
        <label className="ag-search msg-search">
          <Search size={14} />
          <input type="search" value={query} placeholder="Cerca atleta" aria-label="Cerca atleta" onChange={(e) => setQuery(e.target.value)} />
        </label>
        {inboxError ? <p className="form-error" role="alert">{inboxError}</p> : null}
        {threads === null && !inboxError ? <p className="muted msg-pad">Carico…</p> : null}
        {threads && threads.length === 0 ? <p className="muted msg-pad">Non hai ancora atleti con cui scrivere.</p> : null}
        {threads && threads.length > 0 && filtered.length === 0 ? <p className="muted msg-pad">Nessun atleta trovato.</p> : null}
        <ul>
          {filtered.map((t) => (
            <li key={t.athleteId}>
              <button type="button" className={`msg-thread${t.athleteId === selectedId ? " active" : ""}`} onClick={() => select(t.athleteId)} aria-current={t.athleteId === selectedId}>
                <i className="ag-av">{t.initials}</i>
                <span className="msg-thread-text">
                  <span className="msg-thread-top">
                    <strong>{t.athleteName}</strong>
                    <small>{shortWhen(t.lastAt)}</small>
                  </span>
                  <span className="msg-thread-last">
                    {t.lastBody ? `${t.lastFromCoach ? "Tu: " : ""}${t.lastBody}` : "Nessun messaggio"}
                  </span>
                </span>
                {t.unread > 0 ? <b className="msg-badge" aria-label={`${t.unread} non letti`}>{t.unread}</b> : null}
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <section className="msg-chat" aria-label="Conversazione">
        {!selectedId ? (
          <div className="msg-empty">
            <h2>Messaggi</h2>
            <p>Scegli un atleta dall’elenco per leggere e scrivere i messaggi.</p>
          </div>
        ) : (
          <>
            <header className="msg-head">
              <i className="ag-av">{current?.initials ?? "?"}</i>
              <strong>{current?.athleteName ?? "Atleta"}</strong>
            </header>
            <div className="msg-scroll" ref={listRef} onScroll={onScroll}>
              {loadingOlder ? <p className="muted msg-center">Carico i messaggi precedenti…</p> : null}
              {loadingThread && messages.length === 0 ? <p className="muted msg-center">Carico…</p> : null}
              {!loadingThread && messages.length === 0 && !error ? (
                <p className="muted msg-center">Nessun messaggio. Scrivi il primo messaggio a {firstName}.</p>
              ) : null}
              {messages.map((m, i) => {
                const newDay = i === 0 || !sameDay(new Date(messages[i - 1].createdAt), new Date(m.createdAt));
                return (
                  <div key={m.id}>
                    {newDay ? <div className="msg-day"><span>{dayLabel(m.createdAt)}</span></div> : null}
                    <div className={`msg-row ${m.fromCoach ? "mine" : "theirs"}`}>
                      <div className="msg-bubble">
                        <p>{m.body}</p>
                        <small>{timeLabel(m.createdAt)}</small>
                      </div>
                      {m.fromCoach && i === lastCoachIdx && m.readAt ? <span className="msg-read">Letto</span> : null}
                    </div>
                  </div>
                );
              })}
            </div>
            {error ? <p className="form-error msg-error" role="alert">{error}</p> : null}
            <form
              className="msg-composer"
              onSubmit={(e) => {
                e.preventDefault();
                void send();
              }}
            >
              <textarea
                ref={areaRef}
                rows={1}
                value={body}
                disabled={sending}
                placeholder={`Scrivi a ${firstName}…`}
                aria-label="Scrivi un messaggio"
                onChange={(e) => setBody(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void send();
                  }
                }}
              />
              <button type="submit" className="primary-button" disabled={sending || !body.trim()} aria-label="Invia">
                <Send size={16} /> {sending ? "Invio…" : "Invia"}
              </button>
            </form>
          </>
        )}
      </section>
    </div>
  );
}
