"use client";

import { useEffect } from "react";
import { ClipboardPaste } from "lucide-react";
import { setPlannerClip, usePlannerClip } from "@/components/planner-clipboard";

/** Promemoria fisso degli allenamenti negli appunti, visibile in tutte le pagine. */
export function ClipboardPill() {
  const clip = usePlannerClip();

  useEffect(() => {
    if (!clip) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (document.querySelector(".cal-inline, .cal-selbar, .modal-backdrop, .hist-pop, .cal-menu")) return;
      setPlannerClip(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [clip]);

  if (!clip) return null;
  const n = clip.count;
  const verb = clip.mode === "cut" ? (n === 1 ? "tagliato" : "tagliati") : n === 1 ? "copiato" : "copiati";
  return (
    <div className="clip-pill" role="status">
      <ClipboardPaste size={14} />
      <span>
        {n} allenament{n === 1 ? "o" : "i"} {verb} da {clip.sourceAthleteName}
      </span>
      <button type="button" onClick={() => setPlannerClip(null)}>Annulla</button>
    </div>
  );
}
