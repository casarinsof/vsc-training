"use client";

import type { ReactNode } from "react";
import { ArrowDown, ArrowUp, Play, Plus, X } from "lucide-react";
import {
  blockKindLabels,
  blockLetter,
  blockSummary,
  hasVideo,
  isDirectVideo,
  toEmbedUrl,
  type BlockKind,
  type WorkoutBlock
} from "@vsc-training/shared";

const blockKinds: BlockKind[] = ["single", "superset", "circuit"];

interface BlockListEditorProps {
  blocks: WorkoutBlock[];
  openBlockId: string | null;
  onOpenBlock: (id: string | null) => void;
  dragging?: boolean;
  onDragStartBlock?: (index: number) => void;
  onDropAt?: (index: number) => void;
  onAddBlock: () => void;
  onUpdateBlock: (blockId: string, changes: Partial<WorkoutBlock>) => void;
  onRemoveBlock: (blockId: string) => void;
  /** Spostamento con pulsanti (alternativa al trascinamento). */
  onMoveBlock?: (index: number, delta: -1 | 1) => void;
  /** Contenuto extra sotto l'intestazione di ogni blocco (es. risultati dell'atleta). */
  renderExtra?: (block: WorkoutBlock, index: number) => ReactNode;
}

/** Elenco modificabile dei blocchi di un allenamento (usato da ProgramEditor e AthleteWorkoutEditor). */
export function BlockListEditor({
  blocks,
  openBlockId,
  onOpenBlock,
  dragging = false,
  onDragStartBlock,
  onDropAt,
  onAddBlock,
  onUpdateBlock,
  onRemoveBlock,
  onMoveBlock,
  renderExtra
}: BlockListEditorProps) {
  return (
    <>
      <ol className="block-list">
        {blocks.map((block, index) => (
          <li key={block.id}>
            <BlockCard
              block={block}
              letter={blockLetter(index)}
              open={openBlockId === block.id}
              dragging={dragging}
              onToggle={() => onOpenBlock(openBlockId === block.id ? null : block.id)}
              onDragStart={() => onDragStartBlock?.(index)}
              onDrop={() => onDropAt?.(index)}
              onUpdate={(changes) => onUpdateBlock(block.id, changes)}
              onRemove={() => onRemoveBlock(block.id)}
              onMove={onMoveBlock ? (delta) => onMoveBlock(index, delta) : undefined}
              canMoveUp={index > 0}
              canMoveDown={index < blocks.length - 1}
            />
            {renderExtra?.(block, index)}
          </li>
        ))}
      </ol>

      <button type="button" className="add-block" onClick={onAddBlock}>
        <Plus size={14} /> Scrivi un blocco
      </button>
    </>
  );
}

interface BlockCardProps {
  block: WorkoutBlock;
  letter: string;
  open: boolean;
  dragging: boolean;
  onToggle: () => void;
  onDragStart: () => void;
  onDrop: () => void;
  onUpdate: (changes: Partial<WorkoutBlock>) => void;
  onRemove: () => void;
  onMove?: (delta: -1 | 1) => void;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
}

function BlockCard({
  block,
  letter,
  open,
  dragging,
  onToggle,
  onDragStart,
  onDrop,
  onUpdate,
  onRemove,
  onMove,
  canMoveUp,
  canMoveDown
}: BlockCardProps) {
  return (
    <div className={`block${open ? " open" : ""}`}>
      <div
        className="block-head"
        draggable
        onDragStart={onDragStart}
        onDragOver={(event) => {
          if (dragging) event.preventDefault();
        }}
        onDrop={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onDrop();
        }}
        onClick={onToggle}
      >
        <span className="block-letter">{letter}</span>
        <div className="block-head-text">
          <strong>
            {block.title || "Blocco senza titolo"}
            {hasVideo(block) ? (
              <em className="video-badge" title="Video dimostrativo">
                <Play size={9} />
              </em>
            ) : null}
          </strong>
          <span>{blockSummary(block)}</span>
        </div>
        {onMove ? (
          <>
            <button
              type="button"
              className="block-remove"
              title="Sposta su"
              aria-label="Sposta blocco su"
              disabled={!canMoveUp}
              onClick={(event) => {
                event.stopPropagation();
                onMove(-1);
              }}
            >
              <ArrowUp size={12} />
            </button>
            <button
              type="button"
              className="block-remove"
              title="Sposta giù"
              aria-label="Sposta blocco giù"
              disabled={!canMoveDown}
              onClick={(event) => {
                event.stopPropagation();
                onMove(1);
              }}
            >
              <ArrowDown size={12} />
            </button>
          </>
        ) : null}
        <button
          type="button"
          className="block-remove"
          title="Rimuovi blocco"
          onClick={(event) => {
            event.stopPropagation();
            onRemove();
          }}
        >
          <X size={12} />
        </button>
      </div>

      {open ? (
        <div className="block-form">
          <input
            className="block-title"
            value={block.title}
            placeholder="TITOLO DEL BLOCCO"
            onChange={(event) => onUpdate({ title: event.target.value })}
          />

          <div className="kind-chips">
            {blockKinds.map((kind) => (
              <button
                key={kind}
                type="button"
                className={block.kind === kind ? "active" : ""}
                onClick={() => onUpdate({ kind })}
              >
                {blockKindLabels[kind]}
              </button>
            ))}
          </div>

          <textarea
            className="block-instructions"
            value={block.instructions}
            placeholder={"Scrivi il workout come vuoi.\n\nFor time\n24/18 cal assault bike\n30-20-10 toes to bar\n\nTarget sub 12'"}
            rows={10}
            onChange={(event) => onUpdate({ instructions: event.target.value })}
          />

          <div className="block-extra">
            <label>
              RPE
              <input
                type="number"
                min={1}
                max={10}
                value={block.rpe ?? ""}
                placeholder="—"
                onChange={(event) =>
                  onUpdate({ rpe: event.target.value ? Number(event.target.value) : null })
                }
              />
            </label>
            <label>
              Video dimostrativo
              <input
                value={block.videoUrl}
                placeholder="Link YouTube, Vimeo o file .mp4"
                onChange={(event) => onUpdate({ videoUrl: event.target.value })}
              />
            </label>
            <label className="full">
              Note private
              <textarea
                value={block.notes}
                placeholder="Promemoria visibile solo a te…"
                rows={2}
                onChange={(event) => onUpdate({ notes: event.target.value })}
              />
            </label>
          </div>

          {hasVideo(block) ? <VideoPreview url={block.videoUrl} /> : null}
        </div>
      ) : null}
    </div>
  );
}

/** Mostra il video dimostrativo: embed per YouTube/Vimeo, player nativo per i file. */
function VideoPreview({ url }: { url: string }) {
  const embed = toEmbedUrl(url);

  if (embed) {
    return (
      <div className="video-preview">
        <iframe
          src={embed}
          title="Video dimostrativo"
          allow="accelerometer; clipboard-write; encrypted-media; picture-in-picture"
          allowFullScreen
        />
      </div>
    );
  }

  if (isDirectVideo(url)) {
    return (
      <div className="video-preview">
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
