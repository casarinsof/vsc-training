"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  Copy,
  Library,
  Plus,
  SquarePen,
  Trash2,
  X
} from "lucide-react";
import {
  blockLetter,
  groupByDate,
  isoDate,
  monthGrid,
  parseIso,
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

function longDate(iso: string): string {
  const { year, month, day } = parseIso(iso);
  return new Date(year, month - 1, day).toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" });
}

export function AthleteCalendar({ athleteId, athleteName }: { athleteId: string; athleteName: string }) {
  const [today, setToday] = useState("");
  const [cursor, setCursor] = useState<{ year: number; month: number } | null>(null);
  const [workouts, setWorkouts] = useState<AthleteWorkout[]>([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [clipboard, setClipboard] = useState<{ ids: string[]; label: string } | null>(null);
  const [menuDate, setMenuDate] = useState<string | null>(null);
  const [libraryDate, setLibraryDate] = useState<string | null>(null);
  const [editing, setEditing] = useState<AthleteWorkout | null>(null);
  const [deleting, setDeleting] = useState<{ workout: AthleteWorkout; needsConfirm: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const now = isoDate(new Date());
    const p = parseIso(now);
    setToday(now);
    setCursor({ year: p.year, month: p.month });
  }, []);

  const grid = useMemo(() => (cursor ? monthGrid(cursor.year, cursor.month) : []), [cursor]);
  const from = grid[0]?.[0].date;
  const to = grid[5]?.[6].date;

  const load = useCallback(async () => {
    if (!from || !to) return;
    setLoading(true);
    try {
      const { data } = await api(`/api/athletes/${athleteId}/calendar?from=${from}&to=${to}`);
      if (!data.ok) throw new Error(data.error ?? "Non riesco a caricare il calendario.");
      setWorkouts(data.workouts as AthleteWorkout[]);
    } catch (err) {
      setMessage({ type: "error", text: err instanceof Error ? err.message : "Non riesco a caricare il calendario." });
    } finally {
      setLoading(false);
    }
  }, [athleteId, from, to]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!message || message.type === "error") return;
    const t = window.setTimeout(() => setMessage(null), 3000);
    return () => window.clearTimeout(t);
  }, [message]);

  useEffect(() => {
    if (!menuDate) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== "Escape") return;
      if (event instanceof MouseEvent && (event.target as HTMLElement).closest(".cal-menu, .cal-add")) return;
      setMenuDate(null);
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", close);
    };
  }, [menuDate]);

  const byDate = useMemo(() => groupByDate(workouts), [workouts]);

  function shiftMonth(delta: number) {
    if (!cursor) return;
    const d = new Date(cursor.year, cursor.month - 1 + delta, 1);
    setCursor({ year: d.getFullYear(), month: d.getMonth() + 1 });
  }

  function goToday() {
    const p = parseIso(today);
    setCursor({ year: p.year, month: p.month });
  }

  async function addEmpty(date: string) {
    setMenuDate(null);
    setBusy(true);
    const { data } = await api("/api/athlete-workouts", "POST", { athleteId, date });
    setBusy(false);
    if (!data.ok) return setMessage({ type: "error", text: data.error ?? "Aggiunta non riuscita." });
    setMessage({ type: "ok", text: "Allenamento aggiunto" });
    await load();
    setEditing(data.workout as AthleteWorkout);
  }

  async function addFromLibrary(date: string, templateWorkoutId: string) {
    setBusy(true);
    const { data } = await api("/api/athlete-workouts", "POST", { athleteId, date, templateWorkoutId });
    setBusy(false);
    if (!data.ok) return setMessage({ type: "error", text: data.error ?? "Aggiunta non riuscita." });
    setLibraryDate(null);
    setMessage({ type: "ok", text: "Allenamento aggiunto dalla libreria" });
    await load();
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
    await load();
  }

  async function confirmDelete() {
    if (!deleting) return;
    setBusy(true);
    const { status, data } = await api(
      `/api/athlete-workouts/${deleting.workout.id}${deleting.needsConfirm ? "?confirm=1" : ""}`,
      "DELETE"
    );
    setBusy(false);
    if (status === 409 && !deleting.needsConfirm) {
      setDeleting({ workout: deleting.workout, needsConfirm: true });
      return;
    }
    if (!data.ok) {
      setDeleting(null);
      return setMessage({ type: "error", text: data.error ?? "Eliminazione non riuscita." });
    }
    setDeleting(null);
    setClipboard((c) => (c ? { ...c, ids: c.ids.filter((id) => id !== deleting.workout.id) } : c));
    setMessage({ type: "ok", text: "Allenamento eliminato" });
    await load();
  }

  const monthLabel = cursor
    ? new Date(cursor.year, cursor.month - 1, 1).toLocaleDateString("it-IT", { month: "long", year: "numeric" })
    : "";

  return (
    <section className="panel calendar" aria-label={`Calendario di ${athleteName}`}>
      <div className="cal-bar">
        <div className="cal-nav">
          <button type="button" className="cal-icon" onClick={() => shiftMonth(-1)} aria-label="Mese precedente">
            <ChevronLeft size={18} />
          </button>
          <button type="button" className="cal-icon" onClick={() => shiftMonth(1)} aria-label="Mese successivo">
            <ChevronRight size={18} />
          </button>
          <h2 aria-live="polite">{monthLabel}</h2>
          <button type="button" className="ghost" onClick={goToday}>Oggi</button>
        </div>
        <div className="cal-bar-right">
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

      {message ? (
        <p className={message.type === "ok" ? "form-ok" : "form-error"} role={message.type === "error" ? "alert" : "status"}>
          {message.text}
        </p>
      ) : null}

      <div className="cal-grid" role="grid" aria-label={monthLabel}>
        <div className="cal-dow" role="row">
          {dowLabels.map((d) => (
            <span key={d} role="columnheader">{d}</span>
          ))}
        </div>
        {grid.map((week, wi) => (
          <div className="cal-week" role="row" key={wi}>
            {week.map((cell) => {
              const list = byDate.get(cell.date) ?? [];
              const isToday = cell.date === today;
              return (
                <div
                  key={cell.date}
                  role="gridcell"
                  className={`cal-day${cell.inMonth ? "" : " out"}${isToday ? " today" : ""}`}
                  aria-label={longDate(cell.date)}
                >
                  <div className="cal-day-head">
                    <span className="cal-num">{parseIso(cell.date).day}</span>
                    <div className="cal-tools">
                      {list.length > 0 ? (
                        <button
                          type="button"
                          title="Copia giornata"
                          aria-label={`Copia gli allenamenti del ${longDate(cell.date)}`}
                          onClick={() => copyWorkouts(list, `${list.length} allenament${list.length === 1 ? "o" : "i"}`)}
                        >
                          <Copy size={13} />
                        </button>
                      ) : null}
                      <button
                        type="button"
                        title="Incolla"
                        aria-label={`Incolla il ${longDate(cell.date)}`}
                        disabled={!clipboard || clipboard.ids.length === 0 || busy}
                        onClick={() => paste(cell.date)}
                      >
                        <ClipboardPaste size={13} />
                      </button>
                      <button
                        type="button"
                        className="cal-add"
                        title="Aggiungi"
                        aria-label={`Aggiungi un allenamento il ${longDate(cell.date)}`}
                        aria-haspopup="menu"
                        aria-expanded={menuDate === cell.date}
                        onClick={() => setMenuDate(menuDate === cell.date ? null : cell.date)}
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                    {menuDate === cell.date ? (
                      <div className="cal-menu" role="menu">
                        <button type="button" role="menuitem" onClick={() => addEmpty(cell.date)}>
                          <CalendarPlus size={14} /> Allenamento vuoto
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setMenuDate(null);
                            setLibraryDate(cell.date);
                          }}
                        >
                          <Library size={14} /> Dalla libreria
                        </button>
                      </div>
                    ) : null}
                  </div>

                  <ul className="cal-list">
                    {list.map((w) => {
                      const status = workoutStatus(w, today);
                      const title = w.title || "Senza titolo";
                      return (
                        <li key={w.id} className={`cal-card ${status}`}>
                          <button
                            type="button"
                            className="cal-card-main"
                            onClick={() => setEditing(w)}
                            aria-label={`${title}, ${statusLabels[status]}. Apri`}
                          >
                            <strong>{title}</strong>
                            <span className="cal-card-meta">
                              <span className={`cal-status ${status}`}>
                                {status === "completed" ? <Check size={10} /> : status === "missed" ? <X size={10} /> : null}
                                {statusLabels[status]}
                              </span>
                              {w.blocks.length > 0 ? (
                                <em title={`${w.blocks.length} blocchi`}>
                                  {w.blocks.slice(0, 6).map((_, i) => blockLetter(i)).join(" ")}
                                  {w.blocks.length > 6 ? "…" : ""}
                                </em>
                              ) : null}
                            </span>
                          </button>
                          <span className="cal-card-tools">
                            <button type="button" title="Modifica" aria-label={`Modifica ${title}`} onClick={() => setEditing(w)}>
                              <SquarePen size={12} />
                            </button>
                            <button type="button" title="Copia" aria-label={`Copia ${title}`} onClick={() => copyWorkouts([w], `“${title}”`)}>
                              <Copy size={12} />
                            </button>
                            <button
                              type="button"
                              title="Elimina"
                              aria-label={`Elimina ${title}`}
                              className="danger"
                              onClick={() => setDeleting({ workout: w, needsConfirm: false })}
                            >
                              <Trash2 size={12} />
                            </button>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </div>
        ))}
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
            void load();
          }}
        />
      ) : null}

      {libraryDate ? (
        <LibraryPicker
          date={libraryDate}
          busy={busy}
          onClose={() => setLibraryDate(null)}
          onPick={(id) => addFromLibrary(libraryDate, id)}
        />
      ) : null}

      {deleting ? (
        <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setDeleting(null)}>
          <div className="modal" role="alertdialog" aria-modal="true" aria-labelledby="del-title">
            <div className="modal-head">
              <h2 id="del-title">Eliminare l’allenamento?</h2>
            </div>
            {deleting.needsConfirm ? (
              <p className="notice">
                “{deleting.workout.title || "Senza titolo"}” contiene risultati registrati dall’atleta. Se lo elimini,
                i risultati andranno persi.
              </p>
            ) : (
              <p className="muted">
                “{deleting.workout.title || "Senza titolo"}” del {longDate(deleting.workout.scheduledOn)} verrà
                rimosso dal calendario di {athleteName}.
              </p>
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
