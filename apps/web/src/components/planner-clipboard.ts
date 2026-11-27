"use client";

import { useMemo, useSyncExternalStore } from "react";

export interface PlannerClip {
  mode: "copy" | "cut";
  sourceAthleteId: string;
  sourceAthleteName: string;
  ids: string[];
  count: number;
  earliestDate: string;
}

const KEY = "vsc-planner-clipboard";
const EVENT = "vsc-planner-clipboard";

// localStorage (non sessionStorage): gli appunti devono essere gli stessi in tutte le schede del browser.
// Con sessionStorage ogni scheda aveva la sua copia e si incollava una selezione vecchia.
function read(): string {
  try {
    return window.localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

function subscribe(cb: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === KEY) cb();
  };
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", onStorage);
  };
}

export function setPlannerClip(clip: PlannerClip | null) {
  try {
    if (clip && clip.ids.length > 0) window.localStorage.setItem(KEY, JSON.stringify({ ...clip, count: clip.ids.length }));
    else window.localStorage.removeItem(KEY);
    window.sessionStorage.removeItem(KEY); // pulizia della vecchia versione
  } catch {
    /* storage non disponibile */
  }
  window.dispatchEvent(new Event(EVENT));
}

/** Appunti degli allenamenti, condivisi tra le pagine e le schede degli atleti (localStorage). */
export function usePlannerClip(): PlannerClip | null {
  const raw = useSyncExternalStore(subscribe, read, () => "");
  return useMemo(() => {
    if (!raw) return null;
    try {
      return JSON.parse(raw) as PlannerClip;
    } catch {
      return null;
    }
  }, [raw]);
}
