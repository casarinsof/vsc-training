"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, X } from "lucide-react";
import { createBlock, workoutStatus, type AthleteWorkout, type WorkoutBlock } from "@vsc-training/shared";
import { BlockListEditor } from "@/components/BlockListEditor";
import { formatDate } from "@/lib/athlete-types";

interface Props {
  workout: AthleteWorkout;
  today: string;
  onClose: () => void;
  onSaved: (workout: AthleteWorkout) => void;
}

async function call<T>(url: string, method: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body)
  });
  const data = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string } & T;
  if (!response.ok || !data.ok) throw new Error(data.error ?? "Salvataggio non riuscito");
  return data;
}

function toEditable(w: AthleteWorkout): WorkoutBlock[] {
  return w.blocks.map((b) => ({
    id: b.id,
    title: b.title,
    kind: b.kind,
    instructions: b.instructions,
    rpe: b.rpe,
    notes: b.notes,
    videoUrl: b.videoUrl ?? ""
  }));
}

const statusText = { completed: "Completato", missed: "Saltato", upcoming: "In programma" } as const;

function formatDateTime(value: string): string {
  return new Date(value).toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function AthleteWorkoutEditor({ workout, today, onClose, onSaved }: Props) {
  const [title, setTitle] = useState(workout.title);
  const [description, setDescription] = useState(workout.description);
  const [date, setDate] = useState(workout.scheduledOn);
  const [blocks, setBlocks] = useState<WorkoutBlock[]>(() => toEditable(workout));
  const [openBlockId, setOpenBlockId] = useState<string | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const original = useMemo(() => new Map(workout.blocks.map((b) => [b.id, b])), [workout]);
  const status = workoutStatus(workout, today);

  function move(from: number, to: number) {
    setBlocks((current) => {
      if (to < 0 || to >= current.length || from === to) return current;
      const next = [...current];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });
  }

  async function save() {
    if (!date) {
      setError("Indica la data dell’allenamento.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      let latest = workout;
      const changed =
        title !== workout.title || description !== workout.description || date !== workout.scheduledOn;
      if (changed) {
        const res = await call<{ workout: AthleteWorkout }>(`/api/athlete-workouts/${workout.id}`, "PATCH", {
          title,
          description,
          scheduledOn: date
        });
        latest = res.workout;
      }
      const res = await call<{ workout: AthleteWorkout }>(`/api/athlete-workouts/${workout.id}/blocks`, "PUT", {
        blocks: blocks.map((b) => ({
          ...(original.has(b.id) ? { id: b.id } : {}),
          title: b.title,
          kind: b.kind,
          instructions: b.instructions,
          rpe: b.rpe,
          notes: b.notes,
          videoUrl: b.videoUrl.trim() || null
        }))
      });
      latest = res.workout ?? latest;
      onSaved(latest);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Salvataggio non riuscito");
      setBusy(false);
    }
  }

  return (
    <div className="drawer-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="drawer workout-drawer" role="dialog" aria-modal="true" aria-labelledby="aw-title">
        <button type="button" className="panel-toggle drawer-close" onClick={onClose} aria-label="Chiudi">
          <X size={18} />
        </button>

        <p className="eyebrow">ALLENAMENTO DELL’ATLETA</p>
        <h2 id="aw-title" className="aw-heading">
          {title || "Allenamento senza titolo"}
          <span className={`cal-status ${status}`}>{statusText[status]}</span>
        </h2>
        <p className="notice aw-note">Le modifiche valgono solo per questo atleta.</p>

        <div className="aw-fields">
          <label className="field">
            Titolo
            <input
              className="text-input"
              value={title}
              maxLength={120}
              placeholder="Titolo dell’allenamento"
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <label className="field">
            Data
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="field aw-wide">
            Descrizione
            <textarea
              className="text-area"
              rows={3}
              value={description}
              placeholder="Note per l’atleta"
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
        </div>

        {workout.completedAt || workout.sessionRpe !== null || workout.athleteFeedback ? (
          <section className="aw-log" aria-label="Sessione registrata dall’atleta">
            <h3>Sessione registrata</h3>
            <dl>
              {workout.completedAt ? (
                <div><dt>Completato</dt><dd>{formatDateTime(workout.completedAt)}</dd></div>
              ) : null}
              {workout.sessionRpe !== null ? (
                <div><dt>RPE</dt><dd>{String(workout.sessionRpe).replace(".", ",")}</dd></div>
              ) : null}
              {workout.durationMinutes ? (
                <div><dt>Durata</dt><dd>{workout.durationMinutes} min</dd></div>
              ) : null}
            </dl>
            {workout.athleteFeedback ? <p className="aw-feedback">“{workout.athleteFeedback}”</p> : null}
          </section>
        ) : null}

        <h3 className="aw-section">Blocchi</h3>
        <div className="aw-blocks">
          <BlockListEditor
            blocks={blocks}
            openBlockId={openBlockId}
            onOpenBlock={setOpenBlockId}
            dragging={drag !== null}
            onDragStartBlock={setDrag}
            onDropAt={(index) => {
              if (drag !== null) move(drag, index);
              setDrag(null);
            }}
            onMoveBlock={(index, delta) => move(index, index + delta)}
            onAddBlock={() => {
              const created = createBlock("");
              setBlocks((current) => [...current, created]);
              setOpenBlockId(created.id);
            }}
            onUpdateBlock={(id, changes) =>
              setBlocks((current) => current.map((b) => (b.id === id ? { ...b, ...changes } : b)))
            }
            onRemoveBlock={(id) => setBlocks((current) => current.filter((b) => b.id !== id))}
            renderExtra={(block) => {
              const saved = original.get(block.id);
              if (!saved || (!saved.result && !saved.completed && !saved.resultAt)) return null;
              return (
                <div className={`block-result${saved.completed ? " done" : ""}`}>
                  <strong>
                    {saved.completed ? <><Check size={11} /> Fatto</> : "Risultato parziale"}
                    {saved.resultAt ? <em>{formatDateTime(saved.resultAt)}</em> : null}
                  </strong>
                  {saved.result ? <p>{saved.result}</p> : null}
                </div>
              );
            }}
          />
        </div>

        {error ? <p className="form-error" role="alert">{error}</p> : null}

        <div className="modal-actions aw-actions">
          <span className="muted aw-date">{formatDate(date || workout.scheduledOn)}</span>
          <button type="button" className="secondary-button" onClick={onClose}>Annulla</button>
          <button type="button" className="primary-button" disabled={busy} onClick={save}>
            {busy ? "Salvo..." : "Salva"}
          </button>
        </div>
      </aside>
    </div>
  );
}
