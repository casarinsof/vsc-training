"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronDown, GripVertical, Play, Plus, X } from "lucide-react";
import {
  blockKindLabels,
  blockLetter,
  createBlock,
  hasVideo,
  isDirectVideo,
  toEmbedUrl,
  type BlockKind,
  type WorkoutBlock
} from "@vsc-training/shared";

const blockKinds: BlockKind[] = ["single", "superset", "circuit"];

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
  blocks: WorkoutBlock[];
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
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  const q = (selector: string) => root.current?.querySelector<HTMLElement>(selector) ?? null;

  useEffect(() => {
    const target = focusBlockId ? q(`[data-block-text="${focusBlockId}"]`) : q("[data-wo-title]");
    target?.focus({ preventScroll: true });
    root.current?.closest<HTMLElement>(".cal-weekrow")?.scrollIntoView({ block: "start" });
    // solo all'apertura
  }, []);

  useEffect(() => {
    if (!pendingFocus) return;
    q(`[data-block-title="${pendingFocus}"]`)?.focus();
    setPendingFocus(null);
  }, [pendingFocus, blocks]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.querySelector(".modal-backdrop")) closeRef.current("esc");
    };
    const onDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (root.current?.contains(target)) return;
      if (target.closest("[data-selected], .cal-tools, .cal-menu, .modal-backdrop, .toast")) return;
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
          />
        ))}
      </ol>

      <button type="button" className="ci-add" onClick={addBlock}>
        <Plus size={14} /> Blocco
      </button>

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
  extra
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
}) {
  const hasDetails = block.rpe !== null || block.notes.trim() !== "" || hasVideo(block);
  const [details, setDetails] = useState(hasDetails);
  const lines = block.instructions.split("\n").length;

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

      <div className="kind-chips" role="group" aria-label="Tipo di blocco">
        {blockKinds.map((kind) => (
          <button key={kind} type="button" className={block.kind === kind ? "active" : ""} aria-pressed={block.kind === kind} onClick={() => onUpdate({ kind })}>
            {blockKindLabels[kind]}
          </button>
        ))}
      </div>

      <textarea
        className="ib-text"
        data-block-text={block.id}
        rows={Math.min(14, Math.max(3, lines + 1))}
        value={block.instructions}
        placeholder={"Scrivi il workout come vuoi.\nEs. For time\n24/18 cal assault bike"}
        aria-label={`Istruzioni del blocco ${blockLetter(index)}`}
        onChange={(e) => onUpdate({ instructions: e.target.value })}
      />

      <button type="button" className="ib-more" aria-expanded={details} onClick={() => setDetails((v) => !v)}>
        <ChevronDown size={12} style={{ transform: details ? "rotate(180deg)" : undefined }} /> Dettagli (RPE, video, note)
      </button>
      {details ? (
        <div className="ib-details">
          <label>
            RPE
            <input
              type="number"
              min={1}
              max={10}
              value={block.rpe ?? ""}
              placeholder="—"
              onChange={(e) => onUpdate({ rpe: e.target.value ? Number(e.target.value) : null })}
            />
          </label>
          <label>
            Video dimostrativo
            <input value={block.videoUrl} placeholder="Link YouTube, Vimeo o file .mp4" onChange={(e) => onUpdate({ videoUrl: e.target.value })} />
          </label>
          <label className="full">
            Note private
            <textarea rows={2} value={block.notes} placeholder="Promemoria visibile solo a te…" onChange={(e) => onUpdate({ notes: e.target.value })} />
          </label>
          {hasVideo(block) ? <VideoPreview url={block.videoUrl} /> : null}
        </div>
      ) : null}
      {extra}
    </li>
  );
}

/** Anteprima del video: embed per YouTube/Vimeo, player nativo per i file. */
function VideoPreview({ url }: { url: string }) {
  const embed = toEmbedUrl(url);
  if (embed) {
    return (
      <div className="video-preview full">
        <iframe src={embed} title="Video dimostrativo" allow="accelerometer; clipboard-write; encrypted-media; picture-in-picture" allowFullScreen />
      </div>
    );
  }
  if (isDirectVideo(url)) {
    return (
      <div className="video-preview full">
        <video src={url.trim()} controls preload="metadata" />
      </div>
    );
  }
  return (
    <a className="video-link" href={url.trim()} target="_blank" rel="noreferrer">
      <Play size={12} /> Apri il video
    </a>
  );
}
