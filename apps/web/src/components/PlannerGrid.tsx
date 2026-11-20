"use client";

import type { ReactNode, RefObject, UIEventHandler } from "react";
import { Bookmark, CalendarPlus, Check, ClipboardPaste, Copy, Plus, Trash2, X } from "lucide-react";

const dowLabels = ["LUN", "MAR", "MER", "GIO", "VEN", "SAB", "DOM"];

export interface PlannerDay {
  key: string;
  /** Numero/etichetta del giorno nella fascia della settimana (assente nei programmi). */
  band?: ReactNode;
  today?: boolean;
}

export interface PlannerWeek {
  key: string;
  days: PlannerDay[];
  /** Se presente la fascia mostra titolo e azioni invece dei numeri dei giorni. */
  title?: ReactNode;
  actions?: ReactNode;
  /** Editor in linea: occupa tutta la riga sotto le celle, ancorato al giorno indicato. */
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
}

/** Griglia a settimane impilate (stile TrueCoach) condivisa da calendario atleta ed editor programmi. */
export function PlannerGrid({ weeks, renderCell, scrollRef, dowRef, onScroll, ariaLabel, footer }: PlannerGridProps) {
  return (
    <div className="cal-scroll" ref={scrollRef} onScroll={onScroll}>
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
            ) : (
              <div className="cal-band" aria-hidden="true">
                {week.days.map((d) => (
                  <span key={d.key} className={d.today ? "today" : ""}>
                    <Bookmark size={10} />
                    <b>{d.band}</b>
                  </span>
                ))}
              </div>
            )}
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
  onToggleMenu: () => void;
  /** Voci del menu "Aggiungi". */
  menu: ReactNode;
  canPaste: boolean;
  onPaste: () => void;
  canCopy: boolean;
  onCopy: () => void;
  canClear: boolean;
  onClear: () => void;
  clearTitle: string;
  addLabel?: string;
  children?: ReactNode;
}

export function PlannerCell({
  label,
  today,
  active,
  editing,
  onActivate,
  menuOpen,
  onToggleMenu,
  menu,
  canPaste,
  onPaste,
  canCopy,
  onCopy,
  canClear,
  onClear,
  clearTitle,
  addLabel = "Aggiungi un allenamento",
  children
}: PlannerCellProps) {
  return (
    <div
      role="gridcell"
      aria-label={label}
      className={`cal-cell${today ? " today" : ""}${active || menuOpen ? " active" : ""}${editing ? " editing" : ""}`}
      onClick={(e) => e.target === e.currentTarget && onActivate()}
    >
      <div className="cal-tools">
        <button type="button" className="cal-add" title="Aggiungi" aria-label={`${addLabel}: ${label}`} aria-haspopup="menu" aria-expanded={menuOpen} onClick={onToggleMenu}>
          <Plus size={14} />
        </button>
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

export function MenuItem({ icon, onClick, children }: { icon?: "plus" | ReactNode; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" role="menuitem" onClick={onClick}>
      {icon === "plus" ? <CalendarPlus size={14} /> : icon} {children}
    </button>
  );
}

interface PlannerWorkoutProps {
  id: string;
  selected?: boolean;
  title: string;
  status?: "completed" | "missed" | "upcoming";
  statusLabel?: string;
  blocks: Array<{ id: string; title: string }>;
  maxBlocks?: number;
  /** blockId: clic su una riga di blocco, per modificarla subito. */
  onOpen: (blockId?: string) => void;
  onCopy: () => void;
  onDelete: () => void;
}

export function PlannerWorkout({ id, selected, title, status, statusLabel, blocks, maxBlocks = 4, onOpen, onCopy, onDelete }: PlannerWorkoutProps) {
  const shown = blocks.slice(0, maxBlocks);
  return (
    <div className={`cal-wo ${status ?? ""}${selected ? " selected" : ""}`} data-selected={selected ? "true" : undefined}>
      <button
        type="button"
        className="cal-wo-main"
        data-wo-open={id}
        aria-expanded={selected ?? false}
        onClick={(e) => onOpen((e.target as HTMLElement).closest<HTMLElement>("li[data-block-id]")?.dataset.blockId)} aria-label={`${title}${statusLabel ? `, ${statusLabel}` : ""}. Apri`}>
        <strong>
          {status === "completed" ? <Check size={11} className="ok" aria-hidden="true" /> : null}
          {status === "missed" ? <X size={11} className="ko" aria-hidden="true" /> : null}
          {title}
        </strong>
        {shown.length > 0 ? (
          <ul>
            {shown.map((b) => (
              <li key={b.id} data-block-id={b.id}>{b.title || "Blocco senza titolo"}</li>
            ))}
            {blocks.length > shown.length ? <li className="more">+{blocks.length - shown.length} altri</li> : null}
          </ul>
        ) : null}
      </button>
      <span className="cal-wo-tools">
        <button type="button" title="Copia" aria-label={`Copia ${title}`} onClick={onCopy}>
          <Copy size={11} />
        </button>
        <button type="button" className="danger" title="Elimina" aria-label={`Elimina ${title}`} onClick={onDelete}>
          <Trash2 size={11} />
        </button>
      </span>
    </div>
  );
}
