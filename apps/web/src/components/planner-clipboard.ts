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

function read(): string {
  try {
    return window.sessionStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

export function setPlannerClip(clip: PlannerClip | null) {
  try {
    if (clip && clip.ids.length > 0) window.sessionStorage.setItem(KEY, JSON.stringify({ ...clip, count: clip.ids.length }));
    else window.sessionStorage.removeItem(KEY);
  } catch {
    /* sessionStorage non disponibile */
  }
  window.dispatchEvent(new Event(EVENT));
}

/** Appunti degli allenamenti, condivisi tra le pagine degli atleti (sessionStorage). */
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
