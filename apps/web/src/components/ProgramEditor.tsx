"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { CalendarPlus, ClipboardPaste, Copy, PanelLeftClose, PanelLeftOpen, Plus, Trash2, UserPlus, X } from "lucide-react";
import { AssignProgramDialog } from "@/components/AssignProgramDialog";
import { InlineWorkoutEditor, uuid, uuidPattern } from "@/components/InlineWorkoutEditor";
import { MenuItem, PlannerCell, PlannerGrid, PlannerWorkout } from "@/components/PlannerGrid";
import type { AthleteOption, ProgramOption } from "@/lib/athlete-types";
import {
  addBlockToWorkout,
  addWorkoutToDay,
  clearDay,
  countWeekBlocks,
  countWeekWorkouts,
  createBlock,
  createEmptyWeek,
  createWorkout,
  dayNames,
  duplicateWeek,
  moveBlock,
  nextWorkoutName,
  pasteWorkoutsIntoDay,
  removeBlockFromWorkout,
  removeWorkout,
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
  const [clipboard, setClipboard] = useState<Workout[] | null>(null);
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

  function handleCopyWorkouts(list: Workout[]) {
    if (list.length === 0) return;
    setClipboard(list);
    notify(list.length === 1 ? `"${list[0].name}" copiato` : `${list.length} workout copiati`);
  }

  function handlePaste(weekId: string, dayId: string) {
    if (!clipboard) return;
    updateWeek(weekId, (current) => pasteWorkoutsIntoDay(current, dayId, clipboard));
    notify(clipboard.length === 1 ? "Workout incollato" : "Workout incollati");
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
      if (blockId) document.querySelector<HTMLElement>(`[data-block-text="${blockId}"]`)?.focus();
      return;
    }
    setEditing({ weekId, workoutId, focusBlockId: blockId });
  }

  function closeEditing(reason: "done" | "esc" | "outside") {
    const id = editing?.workoutId;
    setEditing(null);
    if (id && reason !== "outside") {
      requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-wo-open="${id}"]`)?.focus());
    }
  }

  function handleDeleteWorkout(week: ProgramWeek, dayId: string, workoutId: string) {
    updateWeek(week.id, (current) => removeWorkout(current, dayId, workoutId));
    if (editing?.workoutId === workoutId) setEditing(null);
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
                  <ClipboardPaste size={14} /> {clipboard.length} negli appunti
                  <button type="button" className="cal-clear" onClick={() => setClipboard(null)} aria-label="Svuota appunti">
                    <X size={12} />
                  </button>
                </span>
              ) : null}
            </div>
          </div>

          <PlannerGrid
            ariaLabel="Settimane del programma"
            weeks={program.weeks.map((week) => ({
              key: week.id,
              days: week.days.map((day) => ({ key: day.id })),
              expanded: (() => {
                if (!editing || editing.weekId !== week.id) return undefined;
                const day = week.days.find((d) => d.workouts.some((x) => x.id === editing.workoutId));
                const workout = day?.workouts.find((x) => x.id === editing.workoutId);
                if (!day || !workout) return undefined;
                return {
                  dayKey: day.id,
                  node: (
                    <InlineWorkoutEditor
                      key={workout.id}
                      heading={`Settimana ${week.weekNumber} · ${dayNames[day.dayNumber - 1]}`}
                      title={workout.name}
                      description={workout.notes}
                      descriptionLabel="Note della sessione per l’atleta"
                      blocks={workout.blocks}
                      saveState={saveState === "idle" ? "saved" : saveState}
                      saveError="Errore di salvataggio"
                      focusBlockId={editing.focusBlockId}
                      onClose={closeEditing}
                      onTitle={(name) => updateWeek(week.id, (c) => updateWorkout(c, workout.id, { name }))}
                      onDescription={(notes) => updateWeek(week.id, (c) => updateWorkout(c, workout.id, { notes }))}
                      onUpdateBlock={(id, changes) => updateWeek(week.id, (c) => updateBlockInWorkout(c, workout.id, id, changes))}
                      onAddBlock={(block) => updateWeek(week.id, (c) => addBlockToWorkout(c, workout.id, block))}
                      onRemoveBlock={(id) => updateWeek(week.id, (c) => removeBlockFromWorkout(c, workout.id, id))}
                      onMoveBlock={(from, to) =>
                        updateWeek(week.id, (c) =>
                          moveBlock(c, { workoutId: workout.id, index: from }, { workoutId: workout.id, index: to })
                        )
                      }
                    />
                  )
                };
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
              return (
                <PlannerCell
                  key={day.id}
                  label={label}
                  active={activeCell === day.id}
                  editing={editing?.weekId === week.id && day.workouts.some((x) => x.id === editing.workoutId)}
                  onActivate={() => setActiveCell(day.id)}
                  menuOpen={menuDay === day.id}
                  onToggleMenu={() => setMenuDay(menuDay === day.id ? null : day.id)}
                  menu={
                    <MenuItem icon={<CalendarPlus size={14} />} onClick={() => handleAddWorkout(week, day.id)}>
                      Aggiungi allenamento
                    </MenuItem>
                  }
                  canPaste={!!clipboard}
                  onPaste={() => handlePaste(week.id, day.id)}
                  canCopy={list.length > 0}
                  onCopy={() => handleCopyWorkouts(list)}
                  canClear={list.length > 0}
                  onClear={() => updateWeek(week.id, (current) => clearDay(current, day.id))}
                  clearTitle="Svuota giornata"
                  addLabel="Aggiungi un allenamento"
                >
                  {list.map((workout) => (
                    <PlannerWorkout
                      key={workout.id}
                      id={workout.id}
                      selected={editing?.workoutId === workout.id}
                      title={workout.name || "Senza titolo"}
                      blocks={workout.blocks}
                      onOpen={(blockId) => openWorkout(week.id, workout.id, blockId)}
                      onCopy={() => handleCopyWorkouts([workout])}
                      onDelete={() => handleDeleteWorkout(week, day.id, workout.id)}
                    />
                  ))}
                </PlannerCell>
              );
            }}
          />
        </section>
      </div>

      {toast ? <div className="toast">{toast}</div> : null}
    </div>
  );
}
