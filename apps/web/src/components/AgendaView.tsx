"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Check, ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import { addDays, isoDate, parseIso, startOfWeekMonday, type CalendarStatus } from "@vsc-training/shared";
import { PlannerGrid } from "@/components/PlannerGrid";

interface Entry {
  athleteId: string;
  athleteName: string;
  initials: string;
  status: CalendarStatus;
  workout: { id: string; title: string; scheduledOn: string; blocks: unknown[] };
}
interface Day {
  date: string;
  entries: Entry[];
}

const statusLabels: Record<CalendarStatus, string> = { completed: "Completato", missed: "Saltato", upcoming: "In programma" };

function monthShort(iso: string): string {
  const { year, month } = parseIso(iso);
  return new Date(year, month - 1, 1).toLocaleDateString("it-IT", { month: "short" }).replace(".", "");
}

function rangeLabel(from: string): string {
  const to = addDays(from, 6);
  const a = parseIso(from);
  const b = parseIso(to);
  const fmt = (d: { year: number; month: number; day: number }, withMonth: boolean) =>
    new Date(d.year, d.month - 1, d.day).toLocaleDateString("it-IT", withMonth ? { day: "numeric", month: "long" } : { day: "numeric" });
  const start = a.month === b.month ? fmt(a, false) : fmt(a, true);
  return `${start} – ${fmt(b, true)} ${b.year}`;
}

/** Agenda di tutti gli atleti: una settimana alla volta, Lun–Dom. */
export function AgendaView() {
  const [today, setToday] = useState("");
  const [weekStart, setWeekStart] = useState("");
  const [days, setDays] = useState<Day[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [onlyMissed, setOnlyMissed] = useState(false);

  useEffect(() => {
    const now = isoDate(new Date());
    setToday(now);
    setWeekStart(startOfWeekMonday(now));
  }, []);

  const load = useCallback(async () => {
    if (!weekStart || !today) return;
    setLoading(true);
    setError("");
    try {
      const to = addDays(weekStart, 6);
      const res = await fetch(`/api/agenda?from=${weekStart}&to=${to}&today=${today}`);
      const data = (await res.json()) as { ok?: boolean; error?: string; days?: Day[] };
      if (!res.ok || !data.ok) throw new Error(data.error ?? "Caricamento non riuscito");
      setDays(data.days ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Caricamento non riuscito");
    } finally {
      setLoading(false);
    }
  }, [weekStart, today]);

  useEffect(() => {
    void load();
  }, [load]);

  const q = query.trim().toLowerCase();
  const byDate = useMemo(() => {
    const map = new Map<string, Entry[]>();
    for (const d of days) {
      map.set(
        d.date,
        d.entries.filter((e) => (!q || e.athleteName.toLowerCase().includes(q)) && (!onlyMissed || e.status === "missed"))
      );
    }
    return map;
  }, [days, q, onlyMissed]);

  const all = [...byDate.values()].flat();
  const counts = {
    total: all.length,
    completed: all.filter((e) => e.status === "completed").length,
    missed: all.filter((e) => e.status === "missed").length
  };

  const weeks = weekStart
    ? [
        {
          key: weekStart,
          days: Array.from({ length: 7 }, (_, i) => {
            const date = addDays(weekStart, i);
            const day = parseIso(date).day;
            return { key: date, today: date === today, band: day === 1 ? `1 ${monthShort(date)}` : day };
          })
        }
      ]
    : [];

  return (
    <div className="agenda-page">
      <div className="cal-topbar">
        <button type="button" className="cal-today-btn" onClick={() => setWeekStart(startOfWeekMonday(today))}>Oggi</button>
        <button type="button" className="cal-arrow" onClick={() => setWeekStart(addDays(weekStart, -7))} aria-label="Settimana precedente">
          <ChevronLeft size={18} />
        </button>
        <button type="button" className="cal-arrow" onClick={() => setWeekStart(addDays(weekStart, 7))} aria-label="Settimana successiva">
          <ChevronRight size={18} />
        </button>
        <h2 aria-live="polite">{weekStart ? rangeLabel(weekStart) : ""}</h2>
        <div className="cal-topbar-right">
          <label className="ag-search">
            <Search size={14} />
            <input type="search" value={query} placeholder="Cerca atleta" aria-label="Cerca atleta" onChange={(e) => setQuery(e.target.value)} />
          </label>
          <button type="button" className={`ag-toggle${onlyMissed ? " active" : ""}`} aria-pressed={onlyMissed} onClick={() => setOnlyMissed((v) => !v)}>
            Solo saltati
          </button>
          <span className="muted">
            {counts.completed}/{counts.total} completati · {counts.missed} {counts.missed === 1 ? "saltato" : "saltati"}
          </span>
          {loading ? <span className="muted">Carico…</span> : null}
          {error ? <span className="form-error" role="alert">{error}</span> : null}
        </div>
      </div>

      <PlannerGrid
        ariaLabel="Agenda della settimana"
        weeks={weeks}
        renderCell={(_, d) => {
          const list = byDate.get(d.key) ?? [];
          return (
            <div key={d.key} role="gridcell" className={`cal-cell ag-cell${d.today ? " today" : ""}`}>
              {list.map((e) => (
                <Link key={e.workout.id} href={`/atleti/${e.athleteId}?data=${e.workout.scheduledOn}`} className={`ag-entry ${e.status}`} title={statusLabels[e.status]}>
                  <span className="ag-who">
                    <i className="ag-av">{e.initials}</i>
                    <b>{e.athleteName}</b>
                    {e.status === "completed" ? <Check size={12} className="ok" aria-label="Completato" /> : null}
                    {e.status === "missed" ? <X size={12} className="ko" aria-label="Saltato" /> : null}
                  </span>
                  <span className="ag-title">{e.workout.title || "Senza titolo"}</span>
                </Link>
              ))}
              {list.length === 0 && !loading && d.today ? <span className="ag-empty">Nessun allenamento</span> : null}
            </div>
          );
        }}
      />
    </div>
  );
}
