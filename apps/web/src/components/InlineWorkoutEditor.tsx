"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Clock, GripVertical, Maximize2, Minimize2, Move, Play, Plus, X } from "lucide-react";
import { WORKOUT_DRAG_TYPE } from "@/components/PlannerGrid";
import { blockLetter, createBlock, hasVideo, type WorkoutBlock } from "@vsc-training/shared";

export type SaveState = "idle" | "saving" | "saved" | "error";
export type CloseReason = "done" | "esc" | "outside";

export const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function uuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

interface Props {
  heading: string;
  title: string;
  description: string;
  descriptionLabel: string;
  warmup: string;
  cooldown: string;
  onWarmup: (value: string) => void;
  onCooldown: (value: string) => void;
  blocks: WorkoutBlock[];
  /** Id dell'allenamento: serve per trascinarlo con ✥. */
  workoutId: string;
  full: boolean;
  onToggleFull: () => void;
  onHistory?: (block: WorkoutBlock, anchor: HTMLElement) => void;
  onTitle: (value: string) => void;
  onDescription: (value: string) => void;
  onUpdateBlock: (id: string, changes: Partial<WorkoutBlock>) => void;
  onAddBlock: (block: WorkoutBlock) => void;
  onRemoveBlock: (id: string) => void;
  onMoveBlock: (from: number, to: number) => void;
  saveState: SaveState;
  saveError?: string;
  onClose: (reason: CloseReason) => void;
  /** Blocco da modificare subito (clic su una riga nella cella). */
  focusBlockId?: string | null;
  notice?: ReactNode;
  footer?: ReactNode;
  blockExtra?: (block: WorkoutBlock) => ReactNode;
}

/** Editor in linea di un allenamento: si apre sotto la settimana, nella griglia. */
export function InlineWorkoutEditor({
  heading,
  title,
  description,
  descriptionLabel,
  warmup,
  cooldown,
  onWarmup,
  onCooldown,
  workoutId,
  full,
  onToggleFull,
  onHistory,
  blocks,
  onTitle,
  onDescription,
  onUpdateBlock,
  onAddBlock,
  onRemoveBlock,
  onMoveBlock,
  saveState,
  saveError,
  onClose,
  focusBlockId,
  notice,
  footer,
  blockExtra
}: Props) {
  const root = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const [pendingFocus, setPendingFocus] = useState<string | null>(null);
  const [warmOpen, setWarmOpen] = useState(false);
  const [coolOpen, setCoolOpen] = useState(false);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  const q = (selector: string) => root.current?.querySelector<HTMLElement>(selector) ?? null;

  useEffect(() => {
    if (focusBlockId === "comments") {
      q("[data-comments]")?.scrollIntoView({ block: "center" });
      q("[data-comment-input]")?.focus({ preventScroll: true });
      return;
    }
    const target =
      focusBlockId === "warmup"
        ? q("[data-warmup]")
        : focusBlockId === "cooldown"
          ? q("[data-cooldown]")
          : focusBlockId
            ? q(`[data-block-text="${focusBlockId}"]`)
            : q("[data-wo-title]");
    target?.focus({ preventScroll: true });
    root.current?.closest<HTMLElement>(".cal-weekrow")?.scrollIntoView({ block: "start" });
    // solo all'apertura
  }, []);

  useEffect(() => {
    if (!pendingFocus) return;
    (pendingFocus === "warmup" || pendingFocus === "cooldown" ? q(`[data-${pendingFocus}]`) : q(`[data-block-title="${pendingFocus}"]`))?.focus();
    setPendingFocus(null);
  }, [pendingFocus, blocks, warmOpen, coolOpen]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.querySelector(".modal-backdrop, .hist-pop")) closeRef.current("esc");
    };
    const onDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (root.current?.contains(target)) return;
      if (target.closest("[data-selected], .cal-tools, .cal-menu, .modal-backdrop, .toast, .hist-pop, .cal-selbar")) return;
      closeRef.current("outside");
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onDown);
    };
  }, []);

  function addBlock() {
    const created = { ...createBlock(""), id: uuid() };
    onAddBlock(created);
    setPendingFocus(created.id);
  }

  return (
    <div className="cal-inline" ref={root} role="group" aria-label={`Modifica allenamento: ${title || "senza titolo"}`}>
      <div className="ci-head">
        <span className="ci-heading">{heading}</span>
        <span className={`ci-state ${saveState}`} role="status" aria-live="polite">
          {saveState === "saving" ? "Salvataggio…" : saveState === "error" ? (saveError ?? "Errore di salvataggio") : "Salvato"}
        </span>
        <span
          className="ci-icon"
          draggable
          title="Trascina per spostare l’allenamento"
          aria-hidden="true"
          onDragStart={(e) => {
            e.dataTransfer.setData(WORKOUT_DRAG_TYPE, workoutId);
            e.dataTransfer.effectAllowed = "move";
          }}
        >
          <Move size={14} />
        </span>
        <button type="button" className="ci-icon" onClick={onToggleFull} title={full ? "Riduci alla colonna" : "Espandi a tutta larghezza"} aria-label={full ? "Riduci alla colonna" : "Espandi a tutta larghezza"} aria-pressed={full}>
          {full ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
        </button>
        <button type="button" className="ci-done" onClick={() => onClose("done")}>Fatto</button>
      </div>
      {notice ? <p className="ci-notice">{notice}</p> : null}

      <div className="ci-top">
        <input
          className="ci-title"
          data-wo-title
          value={title}
          maxLength={120}
          placeholder="Titolo dell’allenamento"
          aria-label="Titolo dell’allenamento"
          onChange={(e) => onTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            const first = blocks[0];
            if (first) q(`[data-block-title="${first.id}"]`)?.focus();
            else addBlock();
          }}
        />
        <textarea
          className="ci-desc"
          rows={2}
          value={description}
          placeholder={descriptionLabel}
          aria-label={descriptionLabel}
          onChange={(e) => onDescription(e.target.value)}
        />
      </div>

      {warmup !== "" || warmOpen ? (
        <div className="ci-sec">
          <div className="ci-sec-head">
            <b>Riscaldamento</b>
            <button type="button" title="Rimuovi riscaldamento" aria-label="Rimuovi riscaldamento" onClick={() => { onWarmup(""); setWarmOpen(false); }}><X size={12} /></button>
          </div>
          <AutoTextarea data-warmup value={warmup} placeholder="Scrivi il riscaldamento" label="Riscaldamento" onChange={onWarmup} />
        </div>
      ) : (
        <button type="button" className="ib-more" onClick={() => { setWarmOpen(true); setPendingFocus("warmup"); }}>+ Aggiungi riscaldamento</button>
      )}

      <ol className="ci-blocks">
        {blocks.map((block, index) => (
          <BlockRow
            key={block.id}
            block={block}
            index={index}
            last={index === blocks.length - 1}
            dragging={drag !== null}
            onDragStart={() => setDrag(index)}
            onDragEnd={() => setDrag(null)}
            onDrop={() => {
              if (drag !== null && drag !== index) onMoveBlock(drag, index);
              setDrag(null);
            }}
            onUpdate={(changes) => onUpdateBlock(block.id, changes)}
            onRemove={() => onRemoveBlock(block.id)}
            onMove={(delta) => onMoveBlock(index, index + delta)}
            extra={blockExtra?.(block)}
            onHistory={onHistory ? (el) => onHistory(block, el) : undefined}
          />
        ))}
      </ol>

      <button type="button" className="ci-add" onClick={addBlock}>
        <Plus size={14} /> Blocco
      </button>

      {cooldown !== "" || coolOpen ? (
        <div className="ci-sec">
          <div className="ci-sec-head">
            <b>Defaticamento</b>
            <button type="button" title="Rimuovi defaticamento" aria-label="Rimuovi defaticamento" onClick={() => { onCooldown(""); setCoolOpen(false); }}><X size={12} /></button>
          </div>
          <AutoTextarea data-cooldown value={cooldown} placeholder="Scrivi il defaticamento" label="Defaticamento" onChange={onCooldown} />
        </div>
      ) : (
        <button type="button" className="ib-more" onClick={() => { setCoolOpen(true); setPendingFocus("cooldown"); }}>+ Aggiungi defaticamento</button>
      )}

      {footer}
    </div>
  );
}

function BlockRow({
  block,
  index,
  last,
  dragging,
  onDragStart,
  onDragEnd,
  onDrop,
  onUpdate,
  onRemove,
  onMove,
  extra,
  onHistory
}: {
  block: WorkoutBlock;
  index: number;
  last: boolean;
  dragging: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  onDrop: () => void;
  onUpdate: (changes: Partial<WorkoutBlock>) => void;
  onRemove: () => void;
  onMove: (delta: -1 | 1) => void;
  extra?: ReactNode;
  onHistory?: (anchor: HTMLElement) => void;
}) {
  const [videoOpen, setVideoOpen] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const video = block.videoUrl.trim();

  // La casella di testo cresce con il contenuto.
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.max(96, el.scrollHeight + 2)}px`;
  }, [block.instructions]);

  return (
    <li
      className="ib"
      onDragOver={(e) => dragging && e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        onDrop();
      }}
    >
      <div className="ib-head">
        <span className="ib-grip" draggable onDragStart={onDragStart} onDragEnd={onDragEnd} title="Trascina per spostare" aria-hidden="true">
          <GripVertical size={13} />
        </span>
        <span className="block-letter">{blockLetter(index)}</span>
        <input
          className="ib-title"
          data-block-title={block.id}
          value={block.title}
          placeholder="Titolo del blocco"
          aria-label={`Titolo del blocco ${blockLetter(index)}`}
          onChange={(e) => onUpdate({ title: e.target.value })}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            e.currentTarget.closest("li")?.querySelector<HTMLElement>("[data-block-text]")?.focus();
          }}
        />
        <div className="ib-actions">
          {onHistory && block.title.trim() ? (
            <button type="button" className="hist" title="Storico dell’esercizio" aria-label={`Storico: ${block.title}`} onClick={(e) => onHistory(e.currentTarget)}>
              <Clock size={13} />
            </button>
          ) : null}
          <button type="button" title="Sposta su" aria-label={`Sposta il blocco ${blockLetter(index)} su`} disabled={index === 0} onClick={() => onMove(-1)}>
            <ArrowUp size={13} />
          </button>
          <button type="button" title="Sposta giù" aria-label={`Sposta il blocco ${blockLetter(index)} giù`} disabled={last} onClick={() => onMove(1)}>
            <ArrowDown size={13} />
          </button>
          <button type="button" className="danger" title="Elimina blocco" aria-label={`Elimina il blocco ${blockLetter(index)}`} onClick={onRemove}>
            <X size={13} />
          </button>
        </div>
      </div>

      <textarea
        ref={area}
        className="ib-text"
        data-block-text={block.id}
        value={block.instructions}
        placeholder={"Scrivi il blocco come vuoi.\n\nEs. 5x5 back squat @ 70%\nRecupero 2'"}
        aria-label={`Testo del blocco ${blockLetter(index)}`}
        onChange={(e) => onUpdate({ instructions: e.target.value })}
      />

      <div className="ib-video">
        {hasVideo(block) ? (
          <a className="video-chip" href={video} target="_blank" rel="noreferrer">
            <Play size={11} /> Video
          </a>
        ) : null}
        {videoOpen ? (
          <input
            autoFocus
            className="ib-video-input"
            value={block.videoUrl}
            placeholder="Link YouTube, Vimeo o file .mp4"
            aria-label="Link del video"
            onChange={(e) => onUpdate({ videoUrl: e.target.value })}
            onBlur={() => setVideoOpen(false)}
            onKeyDown={(e) => (e.key === "Enter" || e.key === "Escape") && (e.preventDefault(), e.stopPropagation(), setVideoOpen(false))}
          />
        ) : (
          <button type="button" className="ib-more" onClick={() => setVideoOpen(true)}>
            {hasVideo(block) ? "Modifica link" : "+ Link video"}
          </button>
        )}
      </div>
      {extra}
    </li>
  );
}

/** Casella di testo che cresce con il contenuto. */
export function AutoTextarea({
  value,
  onChange,
  placeholder,
  label,
  ...rest
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  label: string;
  [key: `data-${string}`]: string | boolean | undefined;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.max(64, el.scrollHeight + 2)}px`;
  }, [value]);
  return (
    <textarea ref={ref} className="ib-text" value={value} placeholder={placeholder} aria-label={label} onChange={(e) => onChange(e.target.value)} {...rest} />
  );
}
