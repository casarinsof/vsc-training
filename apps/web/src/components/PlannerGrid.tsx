"use client";

import { useState, type DragEvent, type ReactNode, type RefObject, type UIEventHandler } from "react";
import { Bookmark, Camera, MessageSquare, CalendarPlus, Check, ClipboardPaste, Clock, Copy, Scissors, Trash2, Users, X, Library } from "lucide-react";
import { blockLetter } from "@vsc-training/shared";

const dowLabels = ["LUN", "MAR", "MER", "GIO", "VEN", "SAB", "DOM"];
export const WORKOUT_DRAG_TYPE = "application/x-vsc-workout";

export interface PlannerDay {
  key: string;
  /** Numero/etichetta del giorno nella fascia (assente = nessuna fascia dei giorni). */
  band?: ReactNode;
  /** Pulsante ⊕ accanto al numero. */
  bandAction?: ReactNode;
  today?: boolean;
}

export interface PlannerWeek {
  key: string;
  days: PlannerDay[];
  /** Fascia con titolo e azioni della settimana (programmi). */
  title?: ReactNode;
  actions?: ReactNode;
  /** Editor a tutta larghezza sotto le celle, ancorato al giorno indicato. */
  expanded?: { dayKey: string; node: ReactNode };
}

interface PlannerGridProps {
  weeks: PlannerWeek[];
  renderCell: (week: PlannerWeek, day: PlannerDay) => ReactNode;
  scrollRef?: RefObject<HTMLDivElement | null>;
  dowRef?: RefObject<HTMLDivElement | null>;
  onScroll?: UIEventHandler<HTMLDivElement>;
  ariaLabel: string;
  footer?: ReactNode;
  /** Indice (0–6) della colonna da allargare durante la modifica. */
  wideDay?: number | null;
  selectMode?: boolean;
}

/** Griglia a settimane impilate (stile TrueCoach) condivisa da calendario atleta ed editor programmi. */
export function PlannerGrid({ weeks, renderCell, scrollRef, dowRef, onScroll, ariaLabel, footer, wideDay, selectMode }: PlannerGridProps) {
  const wide = wideDay !== null && wideDay !== undefined;
  const cols = wide
    ? Array.from({ length: 7 }, (_, i) => (i === wideDay ? "minmax(440px,3fr)" : "minmax(140px,1fr)")).join(" ")
    : "repeat(7,minmax(0,1fr))";
  return (
    <div className={`cal-scroll${selectMode ? " sel-mode" : ""}`} ref={scrollRef} onScroll={onScroll}>
      <div className="cal-inner" style={{ ["--cols" as string]: cols, minWidth: wide ? 1180 : undefined }}>
        <div className="cal-dow" ref={dowRef} role="row">
          {dowLabels.map((d) => (
            <span key={d} role="columnheader">{d}</span>
          ))}
        </div>
        <div role="grid" aria-label={ariaLabel}>
          {weeks.map((week) => (
            <div key={week.key} className="cal-weekrow" data-week={week.key} role="rowgroup">
              {week.title !== undefined ? (
                <div className="cal-band titled">
                  <div className="cal-band-title">{week.title}</div>
                  <div className="cal-band-actions">{week.actions}</div>
                </div>
              ) : null}
              {week.days.some((d) => d.band !== undefined) ? (
                <div className="cal-band">
                  {week.days.map((d) => (
                    <span key={d.key} className={d.today ? "today" : ""}>
                      {d.bandAction}
                      <Bookmark size={10} aria-hidden="true" />
                      <b>{d.band}</b>
                    </span>
                  ))}
                </div>
              ) : null}
              <div className="cal-cells" role="row">
                {week.days.map((d) => renderCell(week, d))}
              </div>
              {week.expanded ? (
                <div
                  className="cal-expand"
                  style={{ ["--col" as string]: Math.max(0, week.days.findIndex((d) => d.key === week.expanded?.dayKey)) }}
                >
                  <i className="cal-caret" aria-hidden="true" />
                  {week.expanded.node}
                </div>
              ) : null}
            </div>
          ))}
          {footer}
        </div>
      </div>
    </div>
  );
}

/** Pulsante ⊕ della fascia del giorno. */
export function BandAdd({ label, open, onClick }: { label: string; open: boolean; onClick: () => void }) {
  return (
    <button type="button" className="cal-add band-add" title="Aggiungi" aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={onClick}>
      ⊕
    </button>
  );
}

interface PlannerCellProps {
  label: string;
  today?: boolean;
  active: boolean;
  /** Giorno con un allenamento in modifica. */
  editing?: boolean;
  onActivate: () => void;
  menuOpen: boolean;
  /** Voci del menu "Aggiungi". */
  menu: ReactNode;
  canPaste: boolean;
  onPaste: () => void;
  canCopy: boolean;
  onCopy: () => void;
  canClear: boolean;
  onClear: () => void;
  clearTitle: string;
  onDropWorkout?: (workoutId: string) => void;
  children?: ReactNode;
}

export function PlannerCell({
  label,
  today,
  active,
  editing,
  onActivate,
  menuOpen,
  menu,
  canPaste,
  onPaste,
  canCopy,
  onCopy,
  canClear,
  onClear,
  clearTitle,
  onDropWorkout,
  children
}: PlannerCellProps) {
  const [over, setOver] = useState(false);
  const accepts = (e: DragEvent) => !!onDropWorkout && Array.from(e.dataTransfer.types).includes(WORKOUT_DRAG_TYPE);
  return (
    <div
      role="gridcell"
      aria-label={label}
      className={`cal-cell${today ? " today" : ""}${active || menuOpen ? " active" : ""}${editing ? " editing" : ""}${over ? " drop" : ""}`}
      onClick={(e) => e.target === e.currentTarget && onActivate()}
      onDragOver={(e) => {
        if (!accepts(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        setOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(e) => {
        setOver(false);
        if (!accepts(e)) return;
        e.preventDefault();
        onDropWorkout?.(e.dataTransfer.getData(WORKOUT_DRAG_TYPE));
      }}
    >
      <div className="cal-tools">
        <button type="button" title="Incolla" aria-label={`Incolla: ${label}`} disabled={!canPaste} onClick={onPaste}>
          <ClipboardPaste size={13} />
        </button>
        <button type="button" title="Copia giornata" aria-label={`Copia gli allenamenti: ${label}`} disabled={!canCopy} onClick={onCopy}>
          <Copy size={13} />
        </button>
        <button type="button" className="danger" title={clearTitle} aria-label={`${clearTitle}: ${label}`} disabled={!canClear} onClick={onClear}>
          <Trash2 size={13} />
        </button>
      </div>
      {menuOpen ? <div className="cal-menu" role="menu">{menu}</div> : null}
      {children}
    </div>
  );
}

export function MenuItem({ icon, onClick, children }: { icon?: ReactNode; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" role="menuitem" onClick={onClick}>
      {icon} {children}
    </button>
  );
}

export const menuIcons = { empty: <CalendarPlus size={14} />, library: <Library size={14} /> };

export interface PlannerBlock {
  id: string;
  title: string;
  text: string;
  result?: string;
  completed?: boolean;
}

interface PlannerWorkoutProps {
  id: string;
  /** In modifica in questo momento. */
  editing?: boolean;
  checked?: boolean;
  onCheck?: (shift: boolean) => void;
  title: string;
  status?: "completed" | "missed" | "upcoming";
  statusLabel?: string;
  warmup?: string;
  cooldown?: string;
  blocks: PlannerBlock[];
  footer?: ReactNode;
  commentCount?: number;
  mediaCount?: number;
  /** blockId: clic su un blocco; "warmup"/"cooldown" per le sezioni. */
  onOpen: (target?: string) => void;
  onCopy: () => void;
  onDelete: () => void;
  onHistory?: (blockTitle: string, anchor: HTMLElement) => void;
  onDragStart?: () => void;
}

export function PlannerWorkout({
  id,
  editing,
  checked,
  onCheck,
  title,
  status,
  statusLabel,
  warmup,
  cooldown,
  blocks,
  footer,
  commentCount,
  mediaCount,
  onOpen,
  onCopy,
  onDelete,
  onHistory,
  onDragStart
}: PlannerWorkoutProps) {
  return (
    <div
      className={`cal-wo ${status ?? ""}${editing ? " selected" : ""}${checked ? " checked" : ""}`}
      data-selected={editing ? "true" : undefined}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(WORKOUT_DRAG_TYPE, id);
        e.dataTransfer.setData("text/plain", title);
        e.dataTransfer.effectAllowed = "move";
        onDragStart?.();
      }}
    >
      <div className="cal-wo-head">
        {onCheck ? (
          <input
            type="checkbox"
            className="cal-check"
            checked={!!checked}
            onChange={() => undefined}
            onClick={(e) => onCheck(e.shiftKey)}
            aria-label={`Seleziona ${title}`}
          />
        ) : null}
        <button type="button" className="cal-wo-title" data-wo-open={id} aria-expanded={editing ?? false} aria-label={`${title}${statusLabel ? `, ${statusLabel}` : ""}. Apri`} onClick={() => onOpen()}>
          {status === "completed" ? <Check size={12} className="ok" aria-hidden="true" /> : null}
          {status === "missed" ? <X size={12} className="ko" aria-hidden="true" /> : null}
          {title}
        </button>
        {commentCount ? (
          <button type="button" className="cal-comments" title="Apri i commenti" aria-label={`${commentCount} commenti${mediaCount ? `, con ${mediaCount} foto o video` : ""}`} onClick={() => onOpen("comments")}>
            <MessageSquare size={11} /> {commentCount}
            {mediaCount ? <Camera size={11} /> : null}
          </button>
        ) : null}
        <span className="cal-wo-tools">
          <button type="button" title="Copia" aria-label={`Copia ${title}`} onClick={onCopy}>
            <Copy size={11} />
          </button>
          <button type="button" className="danger" title="Elimina" aria-label={`Elimina ${title}`} onClick={onDelete}>
            <Trash2 size={11} />
          </button>
        </span>
      </div>

      {warmup ? (
        <button type="button" className="cal-sec" onClick={() => onOpen("warmup")}>
          <b>Riscaldamento</b>
          <span className="cal-text">{warmup}</span>
        </button>
      ) : null}

      {blocks.map((block, i) => (
        <div key={block.id} className="cal-blk">
          <button type="button" className="cal-blk-main" onClick={() => onOpen(block.id)}>
            <b className="cal-blk-title">
              {blockLetter(i)}) {block.title || "Blocco senza titolo"}
            </b>
            {block.text ? <span className="cal-text">{block.text}</span> : null}
          </button>
          {onHistory && block.title.trim() ? (
            <button type="button" className="cal-hist" title="Storico dell’esercizio" aria-label={`Storico: ${block.title}`} onClick={(e) => onHistory(block.title, e.currentTarget)}>
              <Clock size={11} />
            </button>
          ) : null}
          {block.result || block.completed ? (
            <div className={`cal-res${block.completed ? " done" : ""}`}>
              {block.completed ? <Check size={11} aria-label="Completato" /> : null}
              <span>{block.result || "Fatto"}</span>
            </div>
          ) : null}
        </div>
      ))}

      {cooldown ? (
        <button type="button" className="cal-sec" onClick={() => onOpen("cooldown")}>
          <b>Defaticamento</b>
          <span className="cal-text">{cooldown}</span>
        </button>
      ) : null}
      {footer}
    </div>
  );
}

interface SelectionBarProps {
  count: number;
  onCopy: () => void;
  onCut: () => void;
  onSaveLibrary?: () => void;
  onCopyToAthlete?: () => void;
  onDelete: () => void;
  onClear: () => void;
}

export function SelectionBar({ count, onCopy, onCut, onSaveLibrary, onCopyToAthlete, onDelete, onClear }: SelectionBarProps) {
  return (
    <div className="cal-selbar" role="toolbar" aria-label="Azioni sugli allenamenti selezionati">
      <strong>{count === 1 ? "1 allenamento selezionato" : `${count} allenamenti selezionati`}</strong>
      <button type="button" onClick={onClear}>Annulla selezione</button>
      <span className="sel-sep" />
      <button type="button" onClick={onCopy}><Copy size={14} /> Copia</button>
      <button type="button" onClick={onCut}><Scissors size={14} /> Taglia</button>
      {onCopyToAthlete ? (
        <button type="button" onClick={onCopyToAthlete}><Users size={14} /> Copia su altro atleta…</button>
      ) : null}
      {onSaveLibrary ? (
        <button type="button" onClick={onSaveLibrary}><Library size={14} /> Salva in libreria</button>
      ) : null}
      <button type="button" className="danger" onClick={onDelete}><Trash2 size={14} /> Elimina</button>
      <span className="sel-hint">Shift + clic per selezionare più allenamenti</span>
    </div>
  );
}
