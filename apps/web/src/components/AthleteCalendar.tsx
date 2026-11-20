"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Bookmark,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  Copy,
  Library,
  Plus,
  Trash2,
  X
} from "lucide-react";
import {
  addDays,
  groupByDate,
  isoDate,
  parseIso,
  startOfWeekMonday,
  workoutStatus,
  type AthleteWorkout
} from "@vsc-training/shared";
import { AthleteWorkoutEditor } from "@/components/AthleteWorkoutEditor";

interface LibraryProgram {
  programId: string;
  programName: string;
  workouts: Array<{ id: string; title: string; weekNumber: number; dayNumber: number; blockCount: number }>;
}

interface ApiResult {
  ok?: boolean;
  error?: string;
  [key: string]: unknown;
}

async function api(url: string, method = "GET", body?: unknown): Promise<{ status: number; data: ApiResult }> {
  const response = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const data = (await response.json().catch(() => ({}))) as ApiResult;
  return { status: response.status, data };
}

const dowLabels = ["LUN", "MAR", "MER", "GIO", "VEN", "SAB", "DOM"];
const statusLabels = { completed: "Completato", missed: "Saltato", upcoming: "In programma" } as const;
const CHUNK_WEEKS = 8;
const MAX_BLOCKS_SHOWN = 4;

function longDate(iso: string): string {
  const { year, month, day } = parseIso(iso);
  return new Date(year, month - 1, day).toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" });
}

function weekList(first: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) => addDays(first, i * 7));
}

function monthShort(iso: string): string {
  const { year, month } = parseIso(iso);
  return new Date(year, month - 1, 1).toLocaleDateString("it-IT", { month: "short" }).replace(".", "");
}

export function AthleteCalendar({ athleteId, athleteName }: { athleteId: string; athleteName: string }) {
  const [today, setToday] = useState("");
  const [win, setWin] = useState<{ first: string; count: number } | null>(null);
  const [anchor, setAnchor] = useState<{ week: string; n: number } | null>(null);
  const [topWeek, setTopWeek] = useState("");
  const [workouts, setWorkouts] = useState<Map<string, AthleteWorkout>>(new Map());
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [clipboard, setClipboard] = useState<{ ids: string[]; label: string } | null>(null);
  const [menuDate, setMenuDate] = useState<string | null>(null);
  const [todayMenu, setTodayMenu] = useState(false);
  const [activeCell, setActiveCell] = useState<string | null>(null);
  const [libraryDate, setLibraryDate] = useState<string | null>(null);
  const [editing, setEditing] = useState<AthleteWorkout | null>(null);
  const [deleting, setDeleting] = useState<{ list: AthleteWorkout[]; needsConfirm: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const dowRef = useRef<HTMLDivElement>(null);
  const winRef = useRef(win);
  const pendingUp = useRef<number | null>(null);
  const extending = useRef(false);
  const token = useRef(0);
  winRef.current = win;

  const fetchWeeks = useCallback(
    async (firstWeek: string, count: number): Promise<AthleteWorkout[]> => {
      const jobs: Promise<AthleteWorkout[]>[] = [];
      for (let i = 0; i < count; i += CHUNK_WEEKS) {
        const n = Math.min(CHUNK_WEEKS, count - i);
        const from = addDays(firstWeek, i * 7);
        const to = addDays(from, n * 7 - 1);
        jobs.push(
          api(`/api/athletes/${athleteId}/calendar?from=${from}&to=${to}`).then(({ data }) => {
            if (!data.ok) throw new Error(data.error ?? "Non riesco a caricare il calendario.");
            return data.workouts as AthleteWorkout[];
          })
        );
      }
      return (await Promise.all(jobs)).flat();
    },
    [athleteId]
  );

  const reload = useCallback(
    async (w = winRef.current) => {
      if (!w) return;
      const mine = ++token.current;
      setLoading(true);
      try {
        const list = await fetchWeeks(w.first, w.count);
        if (mine !== token.current) return;
        setWorkouts(new Map(list.map((x) => [x.id, x])));
      } catch (err) {
        setMessage({ type: "error", text: err instanceof Error ? err.message : "Non riesco a caricare il calendario." });
      } finally {
        if (mine === token.current) setLoading(false);
      }
    },
    [fetchWeeks]
  );

  const jump = useCallback(
    (week: string) => {
      const next = { first: addDays(week, -14), count: 12 };
      setWin(next);
      setAnchor((a) => ({ week, n: (a?.n ?? 0) + 1 }));
      setTopWeek(week);
      void reload(next);
    },
    [reload]
  );

  useEffect(() => {
    const now = isoDate(new Date());
    setToday(now);
    jump(startOfWeekMonday(now));
  }, []);

  // Dopo aver aggiunto settimane in alto, mantiene ferma la vista.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el && pendingUp.current !== null) {
      el.scrollTop += el.scrollHeight - pendingUp.current;
      pendingUp.current = null;
    }
  }, [win?.first]);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || !anchor) return;
    const row = el.querySelector<HTMLElement>(`[data-week="${anchor.week}"]`);
    if (row) el.scrollTop = row.offsetTop - (dowRef.current?.offsetHeight ?? 0);
  }, [anchor]);

  async function extend(dir: "up" | "down") {
    const w = winRef.current;
    const el = scrollRef.current;
    if (!w || !el || extending.current) return;
    extending.current = true;
    const first = dir === "up" ? addDays(w.first, -CHUNK_WEEKS * 7) : w.first;
    const from = dir === "up" ? first : addDays(w.first, w.count * 7);
    try {
      const list = await fetchWeeks(from, CHUNK_WEEKS);
      setWorkouts((current) => {
        const next = new Map(current);
        list.forEach((x) => next.set(x.id, x));
        return next;
      });
      if (dir === "up") pendingUp.current = el.scrollHeight;
      setWin({ first, count: w.count + CHUNK_WEEKS });
    } catch (err) {
      setMessage({ type: "error", text: err instanceof Error ? err.message : "Non riesco a caricare il calendario." });
    } finally {
      window.setTimeout(() => (extending.current = false), 150);
    }
  }

  const rafId = useRef(0);
  function onScroll() {
    cancelAnimationFrame(rafId.current);
    rafId.current = requestAnimationFrame(() => {
      const el = scrollRef.current;
      if (!el) return;
      const offset = el.scrollTop + (dowRef.current?.offsetHeight ?? 0) + 4;
      const rows = el.querySelectorAll<HTMLElement>("[data-week]");
      let current = "";
      for (const row of rows) {
        if (row.offsetTop + row.offsetHeight > offset) {
          current = row.dataset.week ?? "";
          break;
        }
      }
      if (current) setTopWeek((prev) => (prev === current ? prev : current));
      if (el.scrollTop < 320) void extend("up");
      else if (el.scrollHeight - el.scrollTop - el.clientHeight < 320) void extend("down");
    });
  }

  useEffect(() => {
    if (!message || message.type === "error") return;
    const t = window.setTimeout(() => setMessage(null), 3000);
    return () => window.clearTimeout(t);
  }, [message]);

  useEffect(() => {
    if (!menuDate && !todayMenu && !activeCell) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent) {
        if (event.key !== "Escape") return;
      } else if ((event.target as HTMLElement).closest(".cal-menu, .cal-add, .cal-tools, .cal-today")) {
        return;
      }
      setMenuDate(null);
      setTodayMenu(false);
      setActiveCell(null);
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", close);
    };
  }, [menuDate, todayMenu, activeCell]);

  const byDate = useMemo(() => groupByDate([...workouts.values()]), [workouts]);
  const weeks = useMemo(() => (win ? weekList(win.first, win.count) : []), [win]);
  const todayWeek = today ? startOfWeekMonday(today) : "";

  const monthLabel = (() => {
    if (!topWeek) return "";
    const { year, month } = parseIso(addDays(topWeek, 3));
    const text = new Date(year, month - 1, 1).toLocaleDateString("it-IT", { month: "long", year: "numeric" });
    return text.charAt(0).toUpperCase() + text.slice(1);
  })();

  function shiftWeeks(delta: number) {
    jump(addDays(topWeek || todayWeek, delta * 7));
  }

  async function addEmpty(date: string) {
    setMenuDate(null);
    setBusy(true);
    const { data } = await api("/api/athlete-workouts", "POST", { athleteId, date });
    setBusy(false);
    if (!data.ok) return setMessage({ type: "error", text: data.error ?? "Aggiunta non riuscita." });
    setMessage({ type: "ok", text: "Allenamento aggiunto" });
    await reload();
    setEditing(data.workout as AthleteWorkout);
  }

  async function addFromLibrary(date: string, templateWorkoutId: string) {
    setBusy(true);
    const { data } = await api("/api/athlete-workouts", "POST", { athleteId, date, templateWorkoutId });
    setBusy(false);
    if (!data.ok) return setMessage({ type: "error", text: data.error ?? "Aggiunta non riuscita." });
    setLibraryDate(null);
    setMessage({ type: "ok", text: "Allenamento aggiunto dalla libreria" });
    await reload();
  }

  function copyWorkouts(list: AthleteWorkout[], label: string) {
    if (list.length === 0) return;
    setClipboard({ ids: list.map((w) => w.id), label });
    setMessage({ type: "ok", text: `${label} copiat${list.length === 1 ? "o" : "i"}` });
  }

  async function paste(date: string) {
    if (!clipboard) return;
    setBusy(true);
    const { data } = await api("/api/athlete-workouts/copy", "POST", {
      ids: clipboard.ids,
      targetAthleteId: athleteId,
      targetDate: date
    });
    setBusy(false);
    if (!data.ok) return setMessage({ type: "error", text: data.error ?? "Incolla non riuscito." });
    setMessage({ type: "ok", text: "Allenamenti incollati" });
    await reload();
  }

  async function confirmDelete() {
    if (!deleting) return;
    setBusy(true);
    const logged: AthleteWorkout[] = [];
    let failed = "";
    const removed: string[] = [];
    for (const w of deleting.list) {
      const { status, data } = await api(
        `/api/athlete-workouts/${w.id}${deleting.needsConfirm ? "?confirm=1" : ""}`,
        "DELETE"
      );
      if (status === 409 && !deleting.needsConfirm) logged.push(w);
      else if (!data.ok) failed = data.error ?? "Eliminazione non riuscita.";
      else removed.push(w.id);
    }
    setBusy(false);
    if (removed.length) {
      setClipboard((c) => (c ? { ...c, ids: c.ids.filter((id) => !removed.includes(id)) } : c));
      await reload();
    }
    if (logged.length) {
      setDeleting({ list: logged, needsConfirm: true });
      return;
    }
    setDeleting(null);
    setMessage(
      failed
        ? { type: "error", text: failed }
        : { type: "ok", text: removed.length === 1 ? "Allenamento eliminato" : "Allenamenti eliminati" }
    );
  }

  const deleteNames = deleting
    ? deleting.list.map((w) => `“${w.title || "Senza titolo"}”`).join(", ")
    : "";

  return (
    <section className="cal-planner" aria-label={`Calendario di ${athleteName}`}>
      <div className="cal-topbar">
        <div className="cal-today">
          <button type="button" className="cal-today-btn" aria-haspopup="menu" aria-expanded={todayMenu} onClick={() => setTodayMenu((v) => !v)}>
            Oggi <ChevronDown size={13} />
          </button>
          {todayMenu ? (
            <div className="cal-menu cal-today-menu" role="menu">
              <button type="button" role="menuitem" onClick={() => { setTodayMenu(false); jump(todayWeek); }}>Vai a oggi</button>
              <button type="button" role="menuitem" onClick={() => { setTodayMenu(false); shiftWeeks(-4); }}>4 settimane indietro</button>
              <button type="button" role="menuitem" onClick={() => { setTodayMenu(false); shiftWeeks(4); }}>4 settimane avanti</button>
            </div>
          ) : null}
        </div>
        <button type="button" className="cal-arrow" onClick={() => shiftWeeks(-4)} aria-label="4 settimane indietro">
          <ChevronLeft size={18} />
        </button>
        <button type="button" className="cal-arrow" onClick={() => shiftWeeks(4)} aria-label="4 settimane avanti">
          <ChevronRight size={18} />
        </button>
        <h2 aria-live="polite">{monthLabel}</h2>
        <div className="cal-topbar-right">
          {message ? (
            <span className={message.type === "ok" ? "form-ok" : "form-error"} role={message.type === "error" ? "alert" : "status"}>
              {message.text}
            </span>
          ) : null}
          {clipboard && clipboard.ids.length > 0 ? (
            <span className="clipboard-hint">
              <ClipboardPaste size={14} /> {clipboard.ids.length} negli appunti
              <button type="button" className="cal-clear" onClick={() => setClipboard(null)} aria-label="Svuota appunti">
                <X size={12} />
              </button>
            </span>
          ) : null}
          {loading ? <span className="muted">Carico…</span> : null}
        </div>
      </div>

      <div className="cal-scroll" ref={scrollRef} onScroll={onScroll}>
        <div className="cal-dow" ref={dowRef} role="row">
          {dowLabels.map((d) => (
            <span key={d} role="columnheader">{d}</span>
          ))}
        </div>
        <div role="grid" aria-label="Calendario degli allenamenti">
          {weeks.map((week) => {
            const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
            return (
              <div key={week} className="cal-weekrow" data-week={week} role="rowgroup">
                <div className="cal-band" aria-hidden="true">
                  {days.map((date) => {
                    const day = parseIso(date).day;
                    return (
                      <span key={date} className={date === today ? "today" : ""}>
                        <Bookmark size={10} />
                        <b>{day === 1 ? `1 ${monthShort(date)}` : day}</b>
                      </span>
                    );
                  })}
                </div>
                <div className="cal-cells" role="row">
                  {days.map((date) => {
                    const list = byDate.get(date) ?? [];
                    const isToday = date === today;
                    const label = longDate(date);
                    const showMenu = menuDate === date;
                    return (
                      <div
                        key={date}
                        role="gridcell"
                        aria-label={label}
                        className={`cal-cell${isToday ? " today" : ""}${activeCell === date || showMenu ? " active" : ""}`}
                        onClick={(e) => e.target === e.currentTarget && setActiveCell(date)}
                      >
                        <div className="cal-tools">
                          <button type="button" className="cal-add" title="Aggiungi" aria-label={`Aggiungi un allenamento: ${label}`} aria-haspopup="menu" aria-expanded={showMenu} onClick={() => setMenuDate(showMenu ? null : date)}>
                            <Plus size={14} />
                          </button>
                          <button type="button" title="Incolla" aria-label={`Incolla: ${label}`} disabled={!clipboard || clipboard.ids.length === 0 || busy} onClick={() => paste(date)}>
                            <ClipboardPaste size={13} />
                          </button>
                          <button type="button" title="Copia giornata" aria-label={`Copia gli allenamenti: ${label}`} disabled={list.length === 0} onClick={() => copyWorkouts(list, `${list.length} allenament${list.length === 1 ? "o" : "i"}`)}>
                            <Copy size={13} />
                          </button>
                          <button type="button" className="danger" title="Elimina giornata" aria-label={`Elimina gli allenamenti: ${label}`} disabled={list.length === 0} onClick={() => setDeleting({ list, needsConfirm: false })}>
                            <Trash2 size={13} />
                          </button>
                        </div>
                        {showMenu ? (
                          <div className="cal-menu" role="menu">
                            <button type="button" role="menuitem" onClick={() => addEmpty(date)}>
                              <CalendarPlus size={14} /> Allenamento vuoto
                            </button>
                            <button type="button" role="menuitem" onClick={() => { setMenuDate(null); setLibraryDate(date); }}>
                              <Library size={14} /> Dalla libreria
                            </button>
                          </div>
                        ) : null}

                        {list.map((w) => {
                          const status = workoutStatus(w, today);
                          const title = w.title || "Senza titolo";
                          const shown = w.blocks.slice(0, MAX_BLOCKS_SHOWN);
                          return (
                            <div key={w.id} className={`cal-wo ${status}`}>
                              <button type="button" className="cal-wo-main" onClick={() => setEditing(w)} aria-label={`${title}, ${statusLabels[status]}. Apri`}>
                                <strong>
                                  {status === "completed" ? <Check size={11} className="ok" aria-hidden="true" /> : null}
                                  {status === "missed" ? <X size={11} className="ko" aria-hidden="true" /> : null}
                                  {title}
                                </strong>
                                {shown.length > 0 ? (
                                  <ul>
                                    {shown.map((b) => (
                                      <li key={b.id}>{b.title || "Blocco senza titolo"}</li>
                                    ))}
                                    {w.blocks.length > shown.length ? <li className="more">+{w.blocks.length - shown.length} altri</li> : null}
                                  </ul>
                                ) : null}
                              </button>
                              <span className="cal-wo-tools">
                                <button type="button" title="Copia" aria-label={`Copia ${title}`} onClick={() => copyWorkouts([w], `“${title}”`)}>
                                  <Copy size={11} />
                                </button>
                                <button type="button" className="danger" title="Elimina" aria-label={`Elimina ${title}`} onClick={() => setDeleting({ list: [w], needsConfirm: false })}>
                                  <Trash2 size={11} />
                                </button>
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {editing ? (
        <AthleteWorkoutEditor
          key={editing.id}
          workout={editing}
          today={today}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            setMessage({ type: "ok", text: "Allenamento salvato" });
            void reload();
          }}
        />
      ) : null}

      {libraryDate ? (
        <LibraryPicker date={libraryDate} busy={busy} onClose={() => setLibraryDate(null)} onPick={(id) => addFromLibrary(libraryDate, id)} />
      ) : null}

      {deleting ? (
        <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setDeleting(null)}>
          <div className="modal" role="alertdialog" aria-modal="true" aria-labelledby="del-title">
            <div className="modal-head">
              <h2 id="del-title">{deleting.list.length === 1 ? "Eliminare l’allenamento?" : `Eliminare ${deleting.list.length} allenamenti?`}</h2>
            </div>
            {deleting.needsConfirm ? (
              <p className="notice">
                {deleteNames} contien{deleting.list.length === 1 ? "e" : "gono"} risultati registrati dall’atleta. Se
                elimini, i risultati andranno persi.
              </p>
            ) : (
              <p className="muted">{deleteNames} verr{deleting.list.length === 1 ? "à" : "anno"} rimoss{deleting.list.length === 1 ? "o" : "i"} dal calendario di {athleteName}.</p>
            )}
            <div className="modal-actions">
              <button type="button" className="secondary-button" onClick={() => setDeleting(null)}>Annulla</button>
              <button type="button" className="primary-button danger-fill" disabled={busy} onClick={confirmDelete} autoFocus>
                {deleting.needsConfirm ? "Elimina e perdi i risultati" : "Elimina"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}

function LibraryPicker({
  date,
  busy,
  onClose,
  onPick
}: {
  date: string;
  busy: boolean;
  onClose: () => void;
  onPick: (id: string) => void;
}) {
  const [programs, setPrograms] = useState<LibraryProgram[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    api("/api/programs/library").then(({ data }) => {
      if (cancelled) return;
      if (data.ok) setPrograms(data.programs as LibraryProgram[]);
      else setError(data.error ?? "Non riesco a caricare la libreria.");
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal library-modal" role="dialog" aria-modal="true" aria-labelledby="lib-title">
        <div className="modal-head">
          <h2 id="lib-title">Dalla libreria</h2>
          <button type="button" className="panel-toggle" onClick={onClose} aria-label="Chiudi">
            <X size={18} />
          </button>
        </div>
        <p className="muted">Scegli un allenamento da aggiungere il {longDate(date)}. Viene copiato: le modifiche successive al programma non lo cambiano.</p>
        {error ? <p className="form-error" role="alert">{error}</p> : null}
        {!programs && !error ? <p className="muted">Carico…</p> : null}
        {programs && programs.length === 0 ? <p className="muted">Non ci sono ancora programmi con allenamenti.</p> : null}
        {programs?.map((p) => (
          <section key={p.programId} className="lib-program">
            <h3>{p.programName}</h3>
            <ul>
              {p.workouts.map((w) => (
                <li key={w.id}>
                  <button type="button" disabled={busy} onClick={() => onPick(w.id)}>
                    <span>
                      <strong>{w.title || "Senza titolo"}</strong>
                      <small>Settimana {w.weekNumber} · giorno {w.dayNumber}</small>
                    </span>
                    <em>{w.blockCount} {w.blockCount === 1 ? "blocco" : "blocchi"}</em>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
