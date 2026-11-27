"use client";

import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import type { AthleteWorkout, WorkoutBlock } from "@vsc-training/shared";
import { WorkoutComments } from "@/components/WorkoutComments";
import { InlineWorkoutEditor, type CloseReason, type SaveState } from "@/components/InlineWorkoutEditor";
import { formatDate } from "@/lib/athlete-types";

interface Props {
  workout: AthleteWorkout;
  heading: string;
  focusBlockId?: string | null;
  full: boolean;
  onToggleFull: () => void;
  onHistory?: (title: string, before: string, anchor: HTMLElement) => void;
  onClose: (reason: CloseReason) => void;
  onSaved: (workout: AthleteWorkout) => void;
  onMoved: () => void;
  onError: (message: string) => void;
  athleteName: string;
  onCounts?: (workoutId: string, comments: number, media: number) => void;
}

async function call(url: string, method: string, body: unknown): Promise<AthleteWorkout> {
  const response = await fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string; workout?: AthleteWorkout };
  if (!response.ok || !data.ok || !data.workout) throw new Error(data.error ?? "Errore di salvataggio");
  return data.workout;
}

const toEditable = (w: AthleteWorkout): WorkoutBlock[] =>
  w.blocks.map((b) => ({
    id: b.id,
    title: b.title,
    kind: b.kind,
    instructions: b.instructions,
    rpe: b.rpe,
    notes: b.notes,
    videoUrl: b.videoUrl ?? ""
  }));

const fmtTime = (value: string) =>
  new Date(value).toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Modifica in linea di un allenamento dell'atleta, con salvataggio automatico. */
export function AthleteWorkoutInline({ workout, heading, focusBlockId, full, onToggleFull, onHistory, onClose, onSaved, onMoved, onError, onCounts, athleteName }: Props) {
  const [title, setTitle] = useState(workout.title);
  const [description, setDescription] = useState(workout.description);
  const [warmup, setWarmup] = useState(workout.warmup ?? "");
  const [cooldown, setCooldown] = useState(workout.cooldown ?? "");
  const [blocks, setBlocks] = useState<WorkoutBlock[]>(() => toEditable(workout));
  const [state, setState] = useState<SaveState>("idle");
  const [errorText, setErrorText] = useState("");
  const [moveDate, setMoveDate] = useState(workout.scheduledOn);

  const latest = useRef({ title, description, warmup, cooldown, blocks });
  latest.current = { title, description, warmup, cooldown, blocks };
  const saved = useRef({ title: workout.title, description: workout.description, warmup: workout.warmup ?? "", cooldown: workout.cooldown ?? "", blocks: JSON.stringify(toEditable(workout)) });
  const idMap = useRef(new Map<string, string>());
  const known = useRef(new Set(workout.blocks.map((b) => b.id)));
  const dirty = useRef(false);
  const inFlight = useRef(false);
  const timer = useRef<number | null>(null);
  const callbacks = useRef({ onSaved, onError });
  callbacks.current = { onSaved, onError };
  const workoutRef = useRef(workout);
  workoutRef.current = workout;

  const serverId = (id: string) => idMap.current.get(id) ?? (known.current.has(id) ? id : undefined);

  async function save(): Promise<void> {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    if (!dirty.current) return;
    if (inFlight.current) return;
    inFlight.current = true;
    dirty.current = false;
    let failed = false;
    const snap = latest.current;
    try {
      let result: AthleteWorkout | null = null;
      if (
        snap.title !== saved.current.title ||
        snap.description !== saved.current.description ||
        snap.warmup !== saved.current.warmup ||
        snap.cooldown !== saved.current.cooldown
      ) {
        result = await call(`/api/athlete-workouts/${workout.id}`, "PATCH", {
          title: snap.title,
          description: snap.description,
          warmup: snap.warmup,
          cooldown: snap.cooldown
        });
        saved.current = { ...saved.current, title: snap.title, description: snap.description, warmup: snap.warmup, cooldown: snap.cooldown };
      }
      const json = JSON.stringify(snap.blocks);
      if (json !== saved.current.blocks) {
        result = await call(`/api/athlete-workouts/${workout.id}/blocks`, "PUT", {
          blocks: snap.blocks.map((b) => ({
            ...(serverId(b.id) ? { id: serverId(b.id) } : {}),
            title: b.title,
            kind: b.kind,
            instructions: b.instructions,
            rpe: b.rpe,
            notes: b.notes,
            videoUrl: b.videoUrl.trim() || null
          }))
        });
        saved.current.blocks = json;
        if (result.blocks.length === snap.blocks.length) {
          snap.blocks.forEach((b, i) => {
            idMap.current.set(b.id, result!.blocks[i].id);
            known.current.add(result!.blocks[i].id);
          });
        }
      }
      if (result) callbacks.current.onSaved(result);
      setErrorText("");
      setState(dirty.current ? "saving" : "saved");
    } catch (err) {
      dirty.current = true;
      failed = true;
      const message = err instanceof Error ? err.message : "Errore di salvataggio";
      setErrorText(message);
      setState("error");
      callbacks.current.onError(message);
    } finally {
      inFlight.current = false;
      if (dirty.current && !failed && !timer.current) timer.current = window.setTimeout(() => void save(), 800);
    }
  }

  function change() {
    dirty.current = true;
    setState("saving");
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void save(), 800);
  }

  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current);
    },
    []
  );

  const resultFor = (block: WorkoutBlock) => {
    const id = serverId(block.id) ?? block.id;
    return workoutRef.current.blocks.find((b) => b.id === id);
  };

  async function move() {
    if (!moveDate || moveDate === workout.scheduledOn) return;
    await save();
    try {
      await call(`/api/athlete-workouts/${workout.id}`, "PATCH", { scheduledOn: moveDate });
      onMoved();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Spostamento non riuscito");
    }
  }

  const hasLog = workout.completedAt || workout.sessionRpe !== null || workout.athleteFeedback;

  return (
    <InlineWorkoutEditor
      heading={heading}
      title={title}
      description={description}
      descriptionLabel="Descrizione per l’atleta"
      warmup={warmup}
      cooldown={cooldown}
      onWarmup={(v) => { setWarmup(v); change(); }}
      onCooldown={(v) => { setCooldown(v); change(); }}
      workoutId={workout.id}
      full={full}
      onToggleFull={() => {
        void save().then(() => onToggleFull());
      }}
      onHistory={onHistory ? (block, el) => onHistory(block.title, workout.scheduledOn, el) : undefined}
      blocks={blocks}
      saveState={state}
      saveError={errorText}
      focusBlockId={focusBlockId}
      notice="Le modifiche valgono solo per questo atleta."
      onTitle={(v) => { setTitle(v); change(); }}
      onDescription={(v) => { setDescription(v); change(); }}
      onUpdateBlock={(id, changes) => { setBlocks((c) => c.map((b) => (b.id === id ? { ...b, ...changes } : b))); change(); }}
      onAddBlock={(block) => { setBlocks((c) => [...c, block]); change(); }}
      onRemoveBlock={(id) => { setBlocks((c) => c.filter((b) => b.id !== id)); change(); }}
      onMoveBlock={(from, to) => {
        setBlocks((c) => {
          if (to < 0 || to >= c.length || from === to) return c;
          const next = [...c];
          const [item] = next.splice(from, 1);
          next.splice(to, 0, item);
          return next;
        });
        change();
      }}
      onClose={(reason) => {
        void save();
        onClose(reason);
      }}
      blockExtra={(block) => {
        const r = resultFor(block);
        if (!r || (!r.result && !r.completed && !r.resultAt)) return null;
        return (
          <div className={`ib-result${r.completed ? " done" : ""}`}>
            <strong>
              {r.completed ? <><Check size={11} /> Fatto dall’atleta</> : "Risultato parziale"}
              {r.resultAt ? <em>{fmtTime(r.resultAt)}</em> : null}
            </strong>
            {r.result ? <p>{r.result}</p> : null}
          </div>
        );
      }}
      footer={
        <>
        <WorkoutComments workoutId={workout.id} athleteName={athleteName} onCounts={(c, m) => onCounts?.(workout.id, c, m)} />
        <div className="ci-footer">
          {hasLog ? (
            <div className="ci-log">
              <strong>Sessione registrata</strong>
              {workout.completedAt ? <span>Completato il {fmtTime(workout.completedAt)}</span> : null}
              {workout.sessionRpe !== null ? <span>RPE {String(workout.sessionRpe).replace(".", ",")}</span> : null}
              {workout.durationMinutes ? <span>{workout.durationMinutes} min</span> : null}
              {workout.athleteFeedback ? <em>“{workout.athleteFeedback}”</em> : null}
            </div>
          ) : null}
          <div className="ci-move">
            <label>
              Sposta al
              <input type="date" value={moveDate} onChange={(e) => setMoveDate(e.target.value)} />
            </label>
            <button type="button" className="band-btn" disabled={!moveDate || moveDate === workout.scheduledOn} onClick={() => void move()}>
              Sposta {moveDate && moveDate !== workout.scheduledOn ? `(${formatDate(moveDate)})` : ""}
            </button>
          </div>
        </div>
        </>
      }
    />
  );
}
