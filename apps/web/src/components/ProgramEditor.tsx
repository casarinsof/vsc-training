"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ClipboardPaste, Copy, PanelLeftClose, PanelLeftOpen, Plus, Trash2, UserPlus, X } from "lucide-react";
import { AssignProgramDialog } from "@/components/AssignProgramDialog";
import { InlineWorkoutEditor, uuid, uuidPattern } from "@/components/InlineWorkoutEditor";
import { BandAdd, MenuItem, menuIcons, PlannerCell, PlannerGrid, PlannerWorkout, SelectionBar } from "@/components/PlannerGrid";
import type { AthleteOption, ProgramOption } from "@/lib/athlete-types";
import {
  addBlockToWorkout,
  addWorkoutToDay,
  clearDay,
  cloneWorkout,
  countWeekBlocks,
  countWeekWorkouts,
  createBlock,
  createEmptyWeek,
  createWorkout,
  dayNames,
  duplicateWeek,
  moveBlock,
  nextWorkoutName,
  removeBlockFromWorkout,
  renumberWeeks,
  trainingPrograms,
  updateBlockInWorkout,
  updateWorkout,
  type ProgramWeek,
  type TrainingProgram,
  type Workout
} from "@vsc-training/shared";

/** Il database vuole UUID per allenamenti e blocchi: sostituisce gli id creati nell'editor. */
function ensureUuids(program: TrainingProgram): TrainingProgram {
  let changed = false;
  const weeks = program.weeks.map((week) => ({
    ...week,
    days: week.days.map((day) => ({
      ...day,
      workouts: day.workouts.map((workout) => {
        const blocks = workout.blocks.map((block) => {
          if (uuidPattern.test(block.id)) return block;
          changed = true;
          return { ...block, id: uuid() };
        });
        if (uuidPattern.test(workout.id)) return { ...workout, blocks };
        changed = true;
        return { ...workout, id: uuid(), blocks };
      })
    }))
  }));
  return changed ? { ...program, weeks } : program;
}

function patchWorkout(week: ProgramWeek, workoutId: string, changes: Partial<Pick<Workout, "warmup" | "cooldown">>): ProgramWeek {
  return {
    ...week,
    days: week.days.map((d) => ({ ...d, workouts: d.workouts.map((x) => (x.id === workoutId ? { ...x, ...changes } : x)) }))
  };
}

export type ProgramAthletes = Record<string, Array<{ id: string; name: string }>>;

interface ProgramEditorProps {
  initialPrograms?: TrainingProgram[];
  syncEnabled?: boolean;
  assignOptions?: { programs: ProgramOption[]; athletes: AthleteOption[] };
  /** Atleti reali con questo programma attivo, per id programma. */
  programAthletes?: ProgramAthletes;
}

export function ProgramEditor({ initialPrograms, syncEnabled = false, assignOptions, programAthletes }: ProgramEditorProps) {
  const [assigning, setAssigning] = useState(false);
  const seedPrograms = initialPrograms && initialPrograms.length > 0 ? initialPrograms : trainingPrograms;
  const [programs, setPrograms] = useState<TrainingProgram[]>(seedPrograms);
  const [activeProgramId, setActiveProgramId] = useState(seedPrograms[0]?.id ?? "");
  const [clipboard, setClipboard] = useState<{ items: Array<{ linear: number; workout: Workout }>; mode: "copy" | "cut" } | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [anchorId, setAnchorId] = useState<string | null>(null);
  const [editorFull, setEditorFull] = useState(false);
  const [editing, setEditing] = useState<{ weekId: string; workoutId: string; focusBlockId?: string } | null>(null);
  const [menuDay, setMenuDay] = useState<string | null>(null);
  const [activeCell, setActiveCell] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const hydrated = useRef(false);
  const saveTimer = useRef<number | null>(null);

  const program = useMemo(
    () => programs.find((item) => item.id === activeProgramId) ?? programs[0],
    [programs, activeProgramId]
  );

  useEffect(() => {
    if (!syncEnabled) return;
    if (!program) return;
    if (!hydrated.current) {
      hydrated.current = true;
      return;
    }

    setSaveState("saving");
    if (saveTimer.current) {
      window.clearTimeout(saveTimer.current);
    }

    saveTimer.current = window.setTimeout(async () => {
      const toSave = programs.find((item) => item.id === activeProgramId);
      if (!toSave) return;

      try {
        const response = await fetch(`/api/programs/${toSave.id}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ program: toSave })
        });

        if (!response.ok) throw new Error("sync failed");
        setSaveState("saved");
      } catch {
        setSaveState("error");
      }
    }, 700);

    return () => {
      if (saveTimer.current) {
        window.clearTimeout(saveTimer.current);
      }
    };
  }, [programs, activeProgramId, program, syncEnabled]);

  useEffect(() => {
    if (!menuDay && !activeCell) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent) {
        if (event.key !== "Escape") return;
      } else if ((event.target as HTMLElement).closest(".cal-menu, .cal-tools")) {
        return;
      }
      setMenuDay(null);
      setActiveCell(null);
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", close);
    };
  }, [menuDay, activeCell]);

  function notify(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(null), 2200);
  }

  function updateProgram(updater: (current: TrainingProgram) => TrainingProgram) {
    setPrograms((current) => current.map((item) => (item.id === program.id ? ensureUuids(updater(item)) : item)));
  }

  function updateWeek(weekId: string, updater: (current: ProgramWeek) => ProgramWeek) {
    updateProgram((current) => ({
      ...current,
      weeks: current.weeks.map((item) => (item.id === weekId ? updater(item) : item))
    }));
  }

  function selectProgram(id: string) {
    if (!programs.some((item) => item.id === id)) return;
    setActiveProgramId(id);
    setEditing(null);
  }

  function handleAddWeek() {
    const created = createEmptyWeek(program.weeks.length + 1);
    updateProgram((current) => ({ ...current, weeks: renumberWeeks([...current.weeks, created]) }));
    notify("Settimana aggiunta");
  }

  function handleDuplicateWeek(week: ProgramWeek) {
    const created = duplicateWeek(week, program.weeks.length + 1);
    updateProgram((current) => ({ ...current, weeks: renumberWeeks([...current.weeks, created]) }));
    notify("Settimana duplicata");
  }

  function handleRemoveWeek(week: ProgramWeek) {
    if (program.weeks.length === 1) {
      notify("Serve almeno una settimana");
      return;
    }
    updateProgram((current) => ({
      ...current,
      weeks: renumberWeeks(current.weeks.filter((item) => item.id !== week.id))
    }));
    if (editing?.weekId === week.id) setEditing(null);
    notify("Settimana eliminata");
  }

  const locs = program.weeks.flatMap((w, wi) =>
    w.days.flatMap((d, di) => d.workouts.map((workout) => ({ linear: wi * 7 + di, week: w, day: d, workout })))
  );
  const orderedIds = locs.map((l) => l.workout.id);
  const selectedItems = locs.filter((l) => selected.includes(l.workout.id)).map((l) => ({ linear: l.linear, workout: l.workout }));
  const linearOf = (weekId: string, dayId: string) => {
    const wi = program.weeks.findIndex((w) => w.id === weekId);
    const di = program.weeks[wi]?.days.findIndex((d) => d.id === dayId) ?? 0;
    return wi * 7 + di;
  };

  useEffect(() => {
    if (selected.length === 0) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !editing) setSelected([]);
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

  function setClip(items: Array<{ linear: number; workout: Workout }>, mode: "copy" | "cut") {
    if (items.length === 0) return;
    setClipboard({ items, mode });
    notify(items.length === 1 ? `"${items[0].workout.name}" ${mode === "cut" ? "tagliato" : "copiato"}` : `${items.length} workout ${mode === "cut" ? "tagliati" : "copiati"}`);
  }

  /** Copia o sposta gli allenamenti a partire dal giorno indicato, mantenendo le distanze. */
  function place(items: Array<{ linear: number; workout: Workout }>, target: number, mode: "copy" | "move"): boolean {
    if (items.length === 0) return false;
    const min = Math.min(...items.map((i) => i.linear));
    if (items.some((i) => Math.floor((target + i.linear - min) / 7) >= program.weeks.length)) {
      notify("Non c’è abbastanza spazio: aggiungi altre settimane");
      return false;
    }
    const ids = new Set(items.map((i) => i.workout.id));
    updateProgram((p) => {
      const weeks = p.weeks.map((w) => ({
        ...w,
        days: w.days.map((d) => ({ ...d, workouts: mode === "move" ? d.workouts.filter((x) => !ids.has(x.id)) : [...d.workouts] }))
      }));
      for (const item of items) {
        const t = target + item.linear - min;
        weeks[Math.floor(t / 7)].days[t % 7].workouts.push(mode === "copy" ? cloneWorkout(item.workout) : item.workout);
      }
      return { ...p, weeks };
    });
    return true;
  }

  function handlePaste(week: ProgramWeek, dayId: string) {
    if (!clipboard) return;
    const ok = place(clipboard.items, linearOf(week.id, dayId), clipboard.mode === "cut" ? "move" : "copy");
    if (!ok) return;
    if (clipboard.mode === "cut") {
      setClipboard(null);
      setSelected([]);
    }
    notify(clipboard.mode === "cut" ? "Workout spostati" : clipboard.items.length === 1 ? "Workout incollato" : "Workout incollati");
  }

  function handleDrop(draggedId: string, week: ProgramWeek, dayId: string) {
    const items = selected.includes(draggedId) ? selectedItems : locs.filter((l) => l.workout.id === draggedId).map((l) => ({ linear: l.linear, workout: l.workout }));
    if (items.length === 1 && items[0].linear === linearOf(week.id, dayId)) return;
    if (place(items, linearOf(week.id, dayId), "move")) notify(items.length === 1 ? "Workout spostato" : "Workout spostati");
  }

  function deleteWorkouts(ids: string[]) {
    if (ids.length === 0) return;
    const set = new Set(ids);
    updateProgram((p) => ({
      ...p,
      weeks: p.weeks.map((w) => ({ ...w, days: w.days.map((d) => ({ ...d, workouts: d.workouts.filter((x) => !set.has(x.id)) })) }))
    }));
    if (editing && set.has(editing.workoutId)) setEditing(null);
    setSelected((cur) => cur.filter((x) => !set.has(x)));
    notify(ids.length === 1 ? "Workout eliminato" : "Workout eliminati");
  }

  function handleAddWorkout(week: ProgramWeek, dayId: string) {
    const day = week.days.find((item) => item.id === dayId);
    if (!day) return;
    const created = { ...createWorkout(nextWorkoutName(day)), id: uuid() };
    updateWeek(week.id, (current) => addWorkoutToDay(current, dayId, created));
    setMenuDay(null);
    setEditing({ weekId: week.id, workoutId: created.id });
  }

  function openWorkout(weekId: string, workoutId: string, blockId?: string) {
    if (editing?.workoutId === workoutId) {
      const sel = blockId === "warmup" ? "[data-warmup]" : blockId === "cooldown" ? "[data-cooldown]" : blockId ? `[data-block-text="${blockId}"]` : null;
      if (sel) document.querySelector<HTMLElement>(sel)?.focus();
      return;
    }
    setEditing({ weekId, workoutId, focusBlockId: blockId });
  }

  function closeEditing(reason: "done" | "esc" | "outside") {
    const id = editing?.workoutId;
    setEditing(null);
    setEditorFull(false);
    if (id && reason !== "outside") {
      requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-wo-open="${id}"]`)?.focus());
    }
  }

  if (!program) {
    return <div className="panel">Nessun programma disponibile.</div>;
  }

  const totalWorkouts = program.weeks.reduce((sum, w) => sum + countWeekWorkouts(w), 0);
  const totalBlocks = program.weeks.reduce((sum, w) => sum + countWeekBlocks(w), 0);
  const athletesOf = (id: string, fallback: number) => (programAthletes ? (programAthletes[id]?.length ?? 0) : fallback);
  const realAthletes = programAthletes?.[program.id] ?? [];

  const editingWeek = editing ? program.weeks.find((w) => w.id === editing.weekId) : undefined;
  const editingWorkout = editingWeek?.days.flatMap((d) => d.workouts).find((w) => w.id === editing?.workoutId);

  const editingDayIdx =
    editing && !editorFull
      ? (() => {
          const w = program.weeks.find((x) => x.id === editing.weekId);
          const i = w?.days.findIndex((d) => d.workouts.some((x) => x.id === editing.workoutId)) ?? -1;
          return i >= 0 ? i : null;
        })()
      : null;

  function editorFor(week: ProgramWeek, workout: Workout) {
    const day = week.days.find((d) => d.workouts.some((x) => x.id === workout.id));
    return (
      <InlineWorkoutEditor
        key={workout.id}
        workoutId={workout.id}
        heading={`Sett. ${week.weekNumber} · ${dayNames[(day?.dayNumber ?? 1) - 1]}`}
        title={workout.name}
        description={workout.notes}
        descriptionLabel="Note della sessione per l’atleta"
        warmup={workout.warmup ?? ""}
        cooldown={workout.cooldown ?? ""}
        onWarmup={(warmup) => updateWeek(week.id, (c) => patchWorkout(c, workout.id, { warmup }))}
        onCooldown={(cooldown) => updateWeek(week.id, (c) => patchWorkout(c, workout.id, { cooldown }))}
        full={editorFull}
        onToggleFull={() => setEditorFull((v) => !v)}
        blocks={workout.blocks}
        saveState={saveState === "idle" ? "saved" : saveState}
        saveError="Errore di salvataggio"
        focusBlockId={editing?.focusBlockId}
        onClose={closeEditing}
        onTitle={(name) => updateWeek(week.id, (c) => updateWorkout(c, workout.id, { name }))}
        onDescription={(notes) => updateWeek(week.id, (c) => updateWorkout(c, workout.id, { notes }))}
        onUpdateBlock={(id, changes) => updateWeek(week.id, (c) => updateBlockInWorkout(c, workout.id, id, changes))}
        onAddBlock={(block) => updateWeek(week.id, (c) => addBlockToWorkout(c, workout.id, block))}
        onRemoveBlock={(id) => updateWeek(week.id, (c) => removeBlockFromWorkout(c, workout.id, id))}
        onMoveBlock={(from, to) =>
          updateWeek(week.id, (c) => moveBlock(c, { workoutId: workout.id, index: from }, { workoutId: workout.id, index: to }))
        }
      />
    );
  }

  return (
    <div className="editor">
      <header className="editor-top">
        <div className="editor-title">
          <p className="eyebrow">Editor programmi</p>
          <input
            className="program-title-input"
            value={program.name}
            placeholder="Nome del ciclo"
            aria-label="Nome del programma"
            onChange={(event) => updateProgram((current) => ({ ...current, name: event.target.value }))}
          />
          <input
            className="program-desc-input"
            value={program.description}
            placeholder="Descrizione del ciclo"
            aria-label="Descrizione del programma"
            onChange={(event) => updateProgram((current) => ({ ...current, description: event.target.value }))}
          />
        </div>
        <div className="editor-stats">
          <div>
            <strong>{program.weeks.length}</strong>
            <span>settimane</span>
          </div>
          <div>
            <strong>{totalWorkouts}</strong>
            <span>workout</span>
          </div>
          <div>
            <strong>{totalBlocks}</strong>
            <span>blocchi</span>
          </div>
          {syncEnabled && assignOptions ? (
            <button type="button" className="primary-button assign-cta" onClick={() => setAssigning(true)}>
              <UserPlus size={16} /> Assegna
            </button>
          ) : null}
          {syncEnabled ? (
            <div className={`save-stat ${saveState}`} role="status" aria-live="polite">
              <strong>
                {saveState === "saving" ? "Salvataggio…" : saveState === "error" ? "Errore di salvataggio" : "Salvato"}
              </strong>
              <span>{saveState === "error" ? "riprova a modificare" : "modifiche"}</span>
            </div>
          ) : null}
        </div>
      </header>

      {assigning && assignOptions ? (
        <AssignProgramDialog
          programs={assignOptions.programs}
          athletes={assignOptions.athletes}
          programId={program.id}
          onClose={() => setAssigning(false)}
          onDone={(text) => notify(text)}
        />
      ) : null}

      <div className={`editor-body${panelOpen ? "" : " panel-hidden"}`}>
        {panelOpen ? (
          <aside className="program-list">
            <div className="panel-head">
              <h2>Programmi</h2>
              <button type="button" className="panel-toggle" title="Nascondi pannello" onClick={() => setPanelOpen(false)}>
                <PanelLeftClose size={15} />
              </button>
            </div>
            <ul>
              {programs.map((item) => (
                <li key={item.id}>
                  <button type="button" className={item.id === program.id ? "active" : ""} onClick={() => selectProgram(item.id)}>
                    <span className="program-name">{item.name}</span>
                    <span className="program-meta">
                      {item.isTemplate ? "Template" : `${athletesOf(item.id, item.assignedAthleteIds.length)} atleti`} · {item.goal}
                    </span>
                  </button>
                </li>
              ))}
            </ul>

            <h2>Atleti su questo programma</h2>
            {syncEnabled ? (
              realAthletes.length > 0 ? (
                <ul className="assign-list">
                  {realAthletes.map((athlete) => (
                    <li key={athlete.id}>
                      <Link href={`/atleti/${athlete.id}`}>{athlete.name}</Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">Nessun atleta ha questo programma attivo.</p>
              )
            ) : (
              <p className="muted">Collega Supabase per assegnare il programma agli atleti.</p>
            )}
          </aside>
        ) : (
          <button type="button" className="panel-reopen" title="Mostra programmi" onClick={() => setPanelOpen(true)}>
            <PanelLeftOpen size={15} />
          </button>
        )}

        <section className="board">
          <div className="cal-topbar">
            <h2>Piano delle settimane</h2>
            <div className="cal-topbar-right">
              {clipboard ? (
                <span className="clipboard-hint">
                  <ClipboardPaste size={14} /> {clipboard.items.length} {clipboard.mode === "cut" ? "da spostare" : "negli appunti"}
                  <button type="button" className="cal-clear" onClick={() => setClipboard(null)} aria-label="Svuota appunti">
                    <X size={12} />
                  </button>
                </span>
              ) : null}
            </div>
          </div>

          <PlannerGrid
            ariaLabel="Settimane del programma"
            wideDay={editingDayIdx}
            selectMode={selected.length > 0}
            weeks={program.weeks.map((week) => ({
              key: week.id,
              days: week.days.map((day) => ({
                key: day.id,
                band: `Giorno ${(week.weekNumber - 1) * 7 + day.dayNumber}`,
                bandAction: (
                  <BandAdd
                    label={`Aggiungi un allenamento: ${dayNames[day.dayNumber - 1]}, settimana ${week.weekNumber}`}
                    open={menuDay === day.id}
                    onClick={() => setMenuDay(menuDay === day.id ? null : day.id)}
                  />
                )
              })),
              expanded: (() => {
                if (!editing || !editorFull || editing.weekId !== week.id) return undefined;
                const day = week.days.find((d) => d.workouts.some((x) => x.id === editing.workoutId));
                const workout = day?.workouts.find((x) => x.id === editing.workoutId);
                if (!day || !workout) return undefined;
                return { dayKey: day.id, node: editorFor(week, workout) };
              })(),
              title: (
                <>
                  <span>Settimana {week.weekNumber} ·</span>
                  <input
                    className="week-label-input"
                    value={week.label}
                    placeholder="Titolo (facoltativo)"
                    aria-label={`Titolo della settimana ${week.weekNumber}`}
                    onChange={(event) => {
                      const label = event.target.value;
                      updateWeek(week.id, (current) => ({ ...current, label }));
                    }}
                  />
                </>
              ),
              actions: (
                <>
                  <button type="button" className="band-btn" onClick={() => handleDuplicateWeek(week)}>
                    <Copy size={12} /> Duplica
                  </button>
                  <button type="button" className="band-btn danger" onClick={() => handleRemoveWeek(week)}>
                    <Trash2 size={12} /> Elimina
                  </button>
                </>
              )
            }))}
            footer={
              <button type="button" className="add-week" onClick={handleAddWeek}>
                <Plus size={14} /> Settimana
              </button>
            }
            renderCell={(w, d) => {
              const week = program.weeks.find((item) => item.id === w.key);
              const day = week?.days.find((item) => item.id === d.key);
              if (!week || !day) return null;
              const list = day.workouts;
              const label = `${dayNames[day.dayNumber - 1]}, settimana ${week.weekNumber}`;
              const linear = linearOf(week.id, day.id);
              return (
                <PlannerCell
                  key={day.id}
                  label={label}
                  active={activeCell === day.id}
                  editing={editing?.weekId === week.id && day.workouts.some((x) => x.id === editing.workoutId)}
                  onActivate={() => setActiveCell(day.id)}
                  menuOpen={menuDay === day.id}
                  menu={
                    <MenuItem icon={menuIcons.empty} onClick={() => handleAddWorkout(week, day.id)}>
                      Aggiungi allenamento
                    </MenuItem>
                  }
                  canPaste={!!clipboard}
                  onPaste={() => handlePaste(week, day.id)}
                  canCopy={list.length > 0}
                  onCopy={() => setClip(list.map((x) => ({ linear, workout: x })), "copy")}
                  canClear={list.length > 0}
                  onClear={() => updateWeek(week.id, (current) => clearDay(current, day.id))}
                  clearTitle="Svuota giornata"
                  onDropWorkout={(id) => handleDrop(id, week, day.id)}
                >
                  {list.map((workout) =>
                    editing?.workoutId === workout.id && !editorFull ? (
                      editorFor(week, workout)
                    ) : (
                      <PlannerWorkout
                        key={workout.id}
                        id={workout.id}
                        editing={editing?.workoutId === workout.id}
                        checked={selected.includes(workout.id)}
                        onCheck={(shift) => toggleSelect(workout.id, shift)}
                        title={workout.name || "Senza titolo"}
                        warmup={workout.warmup}
                        cooldown={workout.cooldown}
                        blocks={workout.blocks.map((b) => ({ id: b.id, title: b.title, text: b.instructions }))}
                        onOpen={(target) => openWorkout(week.id, workout.id, target)}
                        onCopy={() => setClip([{ linear, workout }], "copy")}
                        onDelete={() => deleteWorkouts([workout.id])}
                      />
                    )
                  )}
                </PlannerCell>
              );
            }}
          />

          {selected.length > 0 ? (
            <SelectionBar
              count={selected.length}
              onClear={() => setSelected([])}
              onCopy={() => setClip(selectedItems, "copy")}
              onCut={() => setClip(selectedItems, "cut")}
              onDelete={() => deleteWorkouts(selected)}
            />
          ) : null}
        </section>
      </div>

      {toast ? <div className="toast">{toast}</div> : null}
    </div>
  );
}
