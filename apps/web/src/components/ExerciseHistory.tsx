"use client";

import { useEffect, useState } from "react";
import { Check, X } from "lucide-react";
import { formatDate } from "@/lib/athlete-types";

interface Item {
  workoutId: string;
  date: string;
  workoutTitle: string;
  blockTitle: string;
  instructions: string;
  result: string;
  completed: boolean;
  resultAt: string | null;
}

/** Popover con i risultati precedenti dello stesso esercizio. */
export function ExerciseHistory({
  athleteId,
  title,
  before,
  anchor,
  onClose
}: {
  athleteId: string;
  title: string;
  before: string;
  anchor: DOMRect;
  onClose: () => void;
}) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/athletes/${athleteId}/exercise-history?title=${encodeURIComponent(title)}&before=${before}`)
      .then((r) => r.json())
      .then((data: { ok?: boolean; error?: string; items?: Item[] }) => {
        if (cancelled) return;
        if (data.ok) setItems(data.items ?? []);
        else setError(data.error ?? "Non riesco a caricare lo storico.");
      })
      .catch(() => !cancelled && setError("Non riesco a caricare lo storico."));
    return () => {
      cancelled = true;
    };
  }, [athleteId, title, before]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    const onDown = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest(".hist-pop, .cal-hist, .hist")) onClose();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onDown);
    };
  }, [onClose]);

  const left = Math.max(8, Math.min(anchor.left, window.innerWidth - 348));
  const top = Math.min(anchor.bottom + 6, window.innerHeight - 320);

  return (
    <div className="hist-pop" role="dialog" aria-label={`Storico di ${title}`} style={{ left, top }}>
      <div className="hist-head">
        <strong>{title}</strong>
        <button type="button" onClick={onClose} aria-label="Chiudi"><X size={14} /></button>
      </div>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {!items && !error ? <p className="muted">Carico…</p> : null}
      {items && items.length === 0 ? <p className="muted">Nessuno storico per questo esercizio</p> : null}
      <ul>
        {items?.map((i) => (
          <li key={`${i.workoutId}-${i.date}`}>
            <span className="hist-date">{formatDate(i.date)}</span>
            <span className="hist-body">
              {i.result ? <span>{i.result}</span> : <em>nessun risultato</em>}
              {i.completed ? <Check size={12} className="ok" aria-label="Completato" /> : null}
              <small>{i.workoutTitle}</small>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
