"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, ClipboardPaste, X } from "lucide-react";
import Link from "next/link";
import {
  addDays,
  groupByDate,
  isoDate,
  parseIso,
  startOfWeekMonday,
  workoutStatus,
  type AthleteWorkout
} from "@vsc-training/shared";
import { BandAdd, MenuItem, menuIcons, PlannerCell, PlannerGrid, PlannerWorkout, SelectionBar } from "@/components/PlannerGrid";
import { ExerciseHistory } from "@/components/ExerciseHistory";
import { setPlannerClip, usePlannerClip } from "@/components/planner-clipboard";
import { AthleteWorkoutInline } from "@/components/AthleteWorkoutInline";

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

const statusLabels = { completed: "Completato", missed: "Saltato", upcoming: "In programma" } as const;
const CHUNK_WEEKS = 8;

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

export function AthleteCalendar({ athleteId, athleteName, initialDate, athletes }: { athleteId: string; athleteName: string; initialDate?: string; athletes?: Array<{ id: string; name: string }> }) {
  const [today, setToday] = useState("");
  const [win, setWin] = useState<{ first: string; count: number } | null>(null);
  const [anchor, setAnchor] = useState<{ week: string; n: number } | null>(null);
  const [topWeek, setTopWeek] = useState("");
  const [workouts, setWorkouts] = useState<Map<string, AthleteWorkout>>(new Map());
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ type: "ok" | "error"; text: string; href?: string; linkText?: string } | null>(null);
  const clipboard = usePlannerClip();
  const [copyToOpen, setCopyToOpen] = useState(false);
  const [menuDate, setMenuDate] = useState<string | null>(null);
  const [todayMenu, setTodayMenu] = useState(false);
  const [activeCell, setActiveCell] = useState<string | null>(null);
  const [libraryDate, setLibraryDate] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; focusBlockId?: string } | null>(null);
  const [deleting, setDeleting] = useState<{ ids: string[]; names: string; needsConfirm: boolean; loggedCount?: number } | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [anchorId, setAnchorId] = useState<string | null>(null);
  const [history, setHistory] = useState<{ title: string; before: string; rect: DOMRect } | null>(null);
  const [saveLib, setSaveLib] = useState<string | null>(null);
  const [editorFull, setEditorFull] = useState(false);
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
    jump(startOfWeekMonday(initialDate ?? now));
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
    const t = window.setTimeout(() => setMessage(null), message.href ? 8000 : 3000);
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

  const ordered = useMemo(
    () =>
      [...workouts.values()].sort((a, b) => a.scheduledOn.localeCompare(b.scheduledOn) || a.position - b.position || a.id.localeCompare(b.id)),
    [workouts]
  );
  const orderedIds = useMemo(() => ordered.map((w) => w.id), [ordered]);
  const selectedOrdered = orderedIds.filter((id) => selected.includes(id));
  const editingWorkout = editing ? workouts.get(editing.id) : undefined;

  useEffect(() => {
    if (selected.length === 0) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !editing && !document.querySelector(".modal-backdrop, .hist-pop")) setSelected([]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected.length, editing]);

  function toggleSelect(id: string, shift: boolean) {
    if (shift && anchorId && anchorId !== id) {
      const a = orderedIds.indexOf(anchorId);
      const b = orderedIds.indexOf(id);
      if (a >= 0 && b >= 0) {
        const range = orderedIds.slice(Math.min(a, b), Math.max(a, b) + 1);
        setSelected((cur) => [...new Set([...cur, ...range])]);
        setAnchorId(id);
        return;
      }
    }
    setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
    setAnchorId(id);
  }

  async function addEmpty(date: string) {
    setMenuDate(null);
    setBusy(true);
    const { data } = await api("/api/athlete-workouts", "POST", { athleteId, date });
    setBusy(false);
    if (!data.ok) return setMessage({ type: "error", text: data.error ?? "Aggiunta non riuscita." });
    setMessage({ type: "ok", text: "Allenamento aggiunto" });
    await reload();
    setEditing({ id: (data.workout as AthleteWorkout).id });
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

  function setClip(ids: string[], mode: "copy" | "cut") {
    if (ids.length === 0) return;
    const dates = ids.map((id) => workouts.get(id)?.scheduledOn).filter((d): d is string => !!d).sort();
    setPlannerClip({ mode, sourceAthleteId: athleteId, sourceAthleteName: athleteName, ids, count: ids.length, earliestDate: dates[0] ?? "" });
    const label = `${ids.length} allenament${ids.length === 1 ? "o" : "i"}`;
    setMessage({ type: "ok", text: `${label} ${mode === "cut" ? "tagliat" : "copiat"}${ids.length === 1 ? "o" : "i"}` });
  }

  async function copyTo(targetAthleteId: string, date: string, ids: string[]) {
    setBusy(true);
    const { data } = await api("/api/athlete-workouts/copy", "POST", { ids, targetAthleteId, targetDate: date });
    setBusy(false);
    if (!data.ok) return setMessage({ type: "error", text: data.error ?? "Copia non riuscita." });
    setCopyToOpen(false);
    setSelected([]);
    setMessage({ type: "ok", text: ids.length === 1 ? "Allenamento copiato" : "Allenamenti copiati" });
    if (targetAthleteId === athleteId) await reload();
  }

  async function paste(date: string) {
    if (!clipboard) return;
    const sameAthlete = clipboard.sourceAthleteId === athleteId;
    const cut = clipboard.mode === "cut" && sameAthlete;
    setBusy(true);
    const { data } = await api(cut ? "/api/athlete-workouts/move" : "/api/athlete-workouts/copy", "POST", cut
      ? { ids: clipboard.ids, targetDate: date }
      : { ids: clipboard.ids, targetAthleteId: athleteId, targetDate: date });
    setBusy(false);
    if (!data.ok) return setMessage({ type: "error", text: data.error ?? "Incolla non riuscito." });
    const crossCut = clipboard.mode === "cut" && !sameAthlete;
    if (cut || crossCut) {
      setPlannerClip(null);
      setSelected([]);
    }
    setMessage({
      type: "ok",
      text: cut
        ? "Allenamenti spostati"
        : crossCut
          ? "Spostamento tra atleti non possibile: gli allenamenti sono stati copiati."
          : "Allenamenti incollati"
    });
    await reload();
  }

  async function dropWorkout(draggedId: string, date: string) {
    const ids = selected.includes(draggedId) ? selectedOrdered : [draggedId];
    const first = workouts.get(ids[0]);
    if (ids.length === 1 && first?.scheduledOn === date) return;
    setBusy(true);
    const { data } = await api("/api/athlete-workouts/move", "POST", { ids, targetDate: date });
    setBusy(false);
    if (!data.ok) return setMessage({ type: "error", text: data.error ?? "Spostamento non riuscito." });
    setMessage({ type: "ok", text: ids.length === 1 ? "Allenamento spostato" : "Allenamenti spostati" });
    await reload();
  }

  function askDelete(list: AthleteWorkout[]) {
    if (list.length === 0) return;
    setDeleting({ ids: list.map((w) => w.id), names: list.map((w) => `“${w.title || "Senza titolo"}”`).join(", "), needsConfirm: false });
  }

  async function confirmDelete() {
    if (!deleting) return;
    setBusy(true);
    const { status, data } = await api("/api/athlete-workouts/bulk-delete", "POST", {
      ids: deleting.ids,
      ...(deleting.needsConfirm ? { confirm: true } : {})
    });
    setBusy(false);
    if (status === 409 && !deleting.needsConfirm) {
      setDeleting({ ...deleting, needsConfirm: true, loggedCount: Number(data.loggedCount) || undefined });
      return;
    }
    const ids = deleting.ids;
    setDeleting(null);
    if (!data.ok) return setMessage({ type: "error", text: data.error ?? "Eliminazione non riuscita." });
    if (editing && ids.includes(editing.id)) setEditing(null);
    setSelected((cur) => cur.filter((x) => !ids.includes(x)));
    if (clipboard && clipboard.sourceAthleteId === athleteId) setPlannerClip({ ...clipboard, ids: clipboard.ids.filter((id) => !ids.includes(id)) });
    setMessage({ type: "ok", text: ids.length === 1 ? "Allenamento eliminato" : "Allenamenti eliminati" });
    await reload();
  }

  async function saveToLibrary(name: string) {
    setBusy(true);
    const { data } = await api("/api/programs/from-workouts", "POST", { ids: selectedOrdered, name });
    setBusy(false);
    if (!data.ok) return setMessage({ type: "error", text: data.error ?? "Salvataggio non riuscito." });
    setSaveLib(null);
    setSelected([]);
    setMessage({ type: "ok", text: `Programma “${String(data.programName ?? name)}” creato.`, href: "/programmi", linkText: "Apri Programmi" });
  }

  function openWorkout(id: string, target?: string) {
    if (editing?.id === id) {
      const sel = target === "comments" ? "[data-comment-input]" : target === "warmup" ? "[data-warmup]" : target === "cooldown" ? "[data-cooldown]" : target ? `[data-block-text="${target}"]` : null;
      if (sel) document.querySelector<HTMLElement>(sel)?.focus();
      return;
    }
    setEditing({ id, focusBlockId: target });
  }

  function closeEditing(reason: "done" | "esc" | "outside") {
    const id = editing?.id;
    setEditing(null);
    setEditorFull(false);
    if (id && reason !== "outside") {
      requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-wo-open="${id}"]`)?.focus());
    }
  }

  function editorFor(w: AthleteWorkout) {
    return (
      <AthleteWorkoutInline
        key={w.id}
        workout={w}
        heading={longDate(w.scheduledOn)}
        focusBlockId={editing?.focusBlockId}
        full={editorFull}
        onToggleFull={() => setEditorFull((v) => !v)}
        onHistory={(title, before, el) => setHistory({ title, before, rect: el.getBoundingClientRect() })}
        onClose={closeEditing}
        onSaved={(saved) => setWorkouts((m) => new Map(m).set(saved.id, saved))}
        onMoved={() => {
          setEditing(null);
          setMessage({ type: "ok", text: "Allenamento spostato" });
          void reload();
        }}
        onError={(text) => setMessage({ type: "error", text })}
        athleteName={athleteName}
        onCounts={(id, comments, media) =>
          setWorkouts((m) => {
            const cur = m.get(id) as (AthleteWorkout & { commentCount?: number; mediaCount?: number }) | undefined;
            if (!cur || (cur.commentCount ?? 0) === comments && (cur.mediaCount ?? 0) === media) return m;
            return new Map(m).set(id, { ...cur, commentCount: comments, mediaCount: media });
          })
        }
      />
    );
  }

  const monthLabelText = monthLabel;
  const wideDay =
    editingWorkout && !editorFull
      ? (() => {
          const p = parseIso(editingWorkout.scheduledOn);
          return (new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay() + 6) % 7;
        })()
      : null;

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
        <h2 aria-live="polite">{monthLabelText}</h2>
        <div className="cal-topbar-right">
          {message ? (
            <span className={message.type === "ok" ? "form-ok" : "form-error"} role={message.type === "error" ? "alert" : "status"}>
              {message.text}{" "}
              {message.href ? <Link href={message.href}>{message.linkText ?? "Apri"}</Link> : null}
            </span>
          ) : null}
          {loading ? <span className="muted">Carico…</span> : null}
        </div>
      </div>

      <PlannerGrid
        scrollRef={scrollRef}
        dowRef={dowRef}
        onScroll={onScroll}
        ariaLabel="Calendario degli allenamenti"
        wideDay={wideDay}
        selectMode={selected.length > 0}
        weeks={weeks.map((week) => ({
          key: week,
          expanded:
            editingWorkout && editorFull && startOfWeekMonday(editingWorkout.scheduledOn) === week
              ? { dayKey: editingWorkout.scheduledOn, node: editorFor(editingWorkout) }
              : undefined,
          days: Array.from({ length: 7 }, (_, i) => {
            const date = addDays(week, i);
            const day = parseIso(date).day;
            return {
              key: date,
              today: date === today,
              band: day === 1 ? `1 ${monthShort(date)}` : day,
              bandAction: (
                <BandAdd label={`Aggiungi un allenamento: ${longDate(date)}`} open={menuDate === date} onClick={() => setMenuDate(menuDate === date ? null : date)} />
              )
            };
          })
        }))}
        renderCell={(_, d) => {
          const date = d.key;
          const list = byDate.get(date) ?? [];
          const label = longDate(date);
          return (
            <PlannerCell
              key={date}
              label={label}
              today={d.today}
              active={activeCell === date}
              editing={!!editingWorkout && editingWorkout.scheduledOn === date}
              onActivate={() => setActiveCell(date)}
              menuOpen={menuDate === date}
              menu={
                <>
                  <MenuItem icon={menuIcons.empty} onClick={() => addEmpty(date)}>Allenamento vuoto</MenuItem>
                  <MenuItem icon={menuIcons.library} onClick={() => { setMenuDate(null); setLibraryDate(date); }}>Dalla libreria</MenuItem>
                  {clipboard ? (
                    <MenuItem icon={<ClipboardPaste size={14} />} onClick={() => { setMenuDate(null); void paste(date); }}>Incolla qui</MenuItem>
                  ) : null}
                </>
              }
              canPaste={!!clipboard && !busy}
              onPaste={() => paste(date)}
              canCopy={list.length > 0}
              onCopy={() => setClip(list.map((w) => w.id), "copy")}
              canClear={list.length > 0}
              onClear={() => askDelete(list)}
              clearTitle="Elimina giornata"
              onDropWorkout={(id) => void dropWorkout(id, date)}
            >
              {list.map((w) => {
                if (editing?.id === w.id && !editorFull) return editorFor(w);
                const status = workoutStatus(w, today);
                const title = w.title || "Senza titolo";
                return (
                  <PlannerWorkout
                    key={w.id}
                    id={w.id}
                    editing={editing?.id === w.id}
                    checked={selected.includes(w.id)}
                    onCheck={(shift) => toggleSelect(w.id, shift)}
                    title={title}
                    status={status}
                    statusLabel={statusLabels[status]}
                    warmup={w.warmup}
                    cooldown={w.cooldown}
                    blocks={w.blocks.map((b) => ({ id: b.id, title: b.title, text: b.instructions, result: b.result, completed: b.completed }))}
                    footer={
                      w.completedAt && (w.sessionRpe !== null || w.athleteFeedback) ? (
                        <div className="cal-log">
                          {w.sessionRpe !== null ? <b>RPE {String(w.sessionRpe).replace(".", ",")}</b> : null}
                          {w.athleteFeedback ? <span>“{w.athleteFeedback}”</span> : null}
                        </div>
                      ) : null
                    }
                    commentCount={(w as AthleteWorkout & { commentCount?: number }).commentCount}
                    mediaCount={(w as AthleteWorkout & { mediaCount?: number }).mediaCount}
                    onOpen={(target) => openWorkout(w.id, target)}
                    onCopy={() => setClip([w.id], "copy")}
                    onDelete={() => askDelete([w])}
                    onHistory={(blockTitle, el) => setHistory({ title: blockTitle, before: w.scheduledOn, rect: el.getBoundingClientRect() })}
                  />
                );
              })}
            </PlannerCell>
          );
        }}
      />

      {selected.length > 0 ? (
        <SelectionBar
          count={selected.length}
          onClear={() => setSelected([])}
          onCopy={() => setClip(selectedOrdered, "copy")}
          onCut={() => setClip(selectedOrdered, "cut")}
          onSaveLibrary={() => setSaveLib("")}
          onCopyToAthlete={athletes && athletes.length > 1 ? () => setCopyToOpen(true) : undefined}
          onDelete={() => askDelete(selectedOrdered.map((id) => workouts.get(id)).filter((w): w is AthleteWorkout => !!w))}
        />
      ) : null}

      {history ? (
        <ExerciseHistory athleteId={athleteId} title={history.title} before={history.before} anchor={history.rect} onClose={() => setHistory(null)} />
      ) : null}

      {libraryDate ? (
        <LibraryPicker date={libraryDate} busy={busy} onClose={() => setLibraryDate(null)} onPick={(id) => addFromLibrary(libraryDate, id)} />
      ) : null}

      {copyToOpen ? (
        <CopyToAthleteDialog
          athletes={(athletes ?? []).filter((a) => a.id !== athleteId)}
          count={selected.length}
          busy={busy}
          today={today}
          onClose={() => setCopyToOpen(false)}
          onSubmit={(target, date) => void copyTo(target, date, selectedOrdered)}
        />
      ) : null}

      {saveLib !== null ? (
        <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setSaveLib(null)}>
          <form
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="savelib-title"
            onSubmit={(e) => {
              e.preventDefault();
              if (saveLib.trim()) void saveToLibrary(saveLib.trim());
            }}
          >
            <div className="modal-head"><h2 id="savelib-title">Salva in libreria</h2></div>
            <p className="muted">
              Crea un programma con {selected.length === 1 ? "l’allenamento selezionato" : `i ${selected.length} allenamenti selezionati`}, mantenendo la distanza tra i giorni.
            </p>
            <label className="field">
              Nome del programma
              <input className="text-input" autoFocus value={saveLib} maxLength={120} onChange={(e) => setSaveLib(e.target.value)} />
            </label>
            <div className="modal-actions">
              <button type="button" className="secondary-button" onClick={() => setSaveLib(null)}>Annulla</button>
              <button type="submit" className="primary-button" disabled={busy || !saveLib.trim()}>Salva</button>
            </div>
          </form>
        </div>
      ) : null}

      {deleting ? (
        <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setDeleting(null)}>
          <div className="modal" role="alertdialog" aria-modal="true" aria-labelledby="del-title">
            <div className="modal-head">
              <h2 id="del-title">{deleting.ids.length === 1 ? "Eliminare l’allenamento?" : `Eliminare ${deleting.ids.length} allenamenti?`}</h2>
            </div>
            {deleting.needsConfirm ? (
              <p className="notice">
                {deleting.loggedCount
                  ? `${deleting.loggedCount} ${deleting.loggedCount === 1 ? "allenamento contiene" : "allenamenti contengono"} risultati registrati dall’atleta. `
                  : "Alcuni allenamenti contengono risultati registrati dall’atleta. "}
                Se elimini, i risultati andranno persi.
              </p>
            ) : (
              <p className="muted">{deleting.names} verr{deleting.ids.length === 1 ? "à" : "anno"} rimoss{deleting.ids.length === 1 ? "o" : "i"} dal calendario di {athleteName}.</p>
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

function CopyToAthleteDialog({
  athletes,
  count,
  busy,
  today,
  onClose,
  onSubmit
}: {
  athletes: Array<{ id: string; name: string }>;
  count: number;
  busy: boolean;
  today: string;
  onClose: () => void;
  onSubmit: (athleteId: string, date: string) => void;
}) {
  const [target, setTarget] = useState(athletes[0]?.id ?? "");
  const [date, setDate] = useState(today);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="copyto-title"
        onSubmit={(e) => {
          e.preventDefault();
          if (target && date) onSubmit(target, date);
        }}
      >
        <div className="modal-head"><h2 id="copyto-title">Copia su altro atleta</h2></div>
        <p className="muted">
          {count === 1 ? "L’allenamento selezionato" : `I ${count} allenamenti selezionati`} verr{count === 1 ? "à" : "anno"} copiat{count === 1 ? "o" : "i"} senza risultati, mantenendo la distanza tra i giorni.
        </p>
        <label className="field">
          Atleta
          <select value={target} onChange={(e) => setTarget(e.target.value)}>
            {athletes.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
        </label>
        <label className="field">
          A partire dal
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </label>
        <div className="modal-actions">
          <button type="button" className="secondary-button" onClick={onClose}>Annulla</button>
          <button type="submit" className="primary-button" disabled={busy || !target || !date}>Copia</button>
        </div>
      </form>
    </div>
  );
}
