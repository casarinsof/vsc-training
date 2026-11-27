import type { BlockKind } from "./programs";

export type CalendarStatus = "completed" | "missed" | "upcoming";

export interface AthleteWorkoutBlock {
  id: string;
  position: number;
  title: string;
  kind: BlockKind;
  instructions: string;
  rpe: number | null;
  notes: string;
  videoUrl: string | null;
  result: string;
  completed: boolean;
  resultAt: string | null;
}

export interface AthleteWorkout {
  id: string;
  athleteId: string;
  coachId: string;
  scheduledOn: string;
  position: number;
  title: string;
  description: string;
  warmup: string;
  cooldown: string;
  assignmentId: string | null;
  sourceProgramId: string | null;
  sourceWorkoutId: string | null;
  startedAt: string | null;
  completedAt: string | null;
  sessionRpe: number | null;
  athleteFeedback: string;
  durationMinutes: number | null;
  commentCount?: number;
  mediaCount?: number;
  blocks: AthleteWorkoutBlock[];
}

export interface ClientSummary {
  athleteId: string;
  c7Done: number;
  c7Sched: number;
  c30Done: number;
  c30Sched: number;
  c90Done: number;
  c90Sched: number;
  nextDue: string | null;
  lastCompletedAt: string | null;
}

export interface CalendarCell {
  date: string;
  inMonth: boolean;
}

const pad = (n: number, w = 2) => String(n).padStart(w, "0");

/** Data di calendario LOCALE del dispositivo (campi locali) come YYYY-MM-DD: usare per "oggi". */
export function isoDate(d: Date): string {
  return `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseIso(s: string): { year: number; month: number; day: number } {
  const [year, month, day] = s.slice(0, 10).split("-").map(Number);
  return { year, month, day };
}

function toUtc(s: string): Date {
  const { year, month, day } = parseIso(s);
  return new Date(Date.UTC(year, month - 1, day));
}

function fromUtc(d: Date): string {
  return `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function addDays(iso: string, n: number): string {
  const d = toUtc(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return fromUtc(d);
}

export function compareIso(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Differenza in giorni b - a. */
function diffDays(a: string, b: string): number {
  return Math.round((toUtc(b).getTime() - toUtc(a).getTime()) / 86400000);
}

export function startOfWeekMonday(iso: string): string {
  const dow = (toUtc(iso).getUTCDay() + 6) % 7;
  return addDays(iso, -dow);
}

/** Griglia 6×7 Lunedì-first per il mese (1-12). */
export function monthGrid(year: number, month: number): CalendarCell[][] {
  const first = `${pad(year, 4)}-${pad(month)}-01`;
  const start = startOfWeekMonday(first);
  return Array.from({ length: 6 }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => {
      const date = addDays(start, w * 7 + d);
      const p = parseIso(date);
      return { date, inMonth: p.year === year && p.month === month };
    })
  );
}

export function templateDate(startsOn: string, weekNumber: number, dayNumber: number): string {
  return addDays(startsOn, (weekNumber - 1) * 7 + (dayNumber - 1));
}

export function workoutStatus(
  w: { scheduledOn: string; completedAt: string | null },
  today: string
): CalendarStatus {
  if (w.completedAt) return "completed";
  return w.scheduledOn < today ? "missed" : "upcoming";
}

export function compliancePct(done: number, sched: number): number | null {
  if (sched <= 0) return null;
  return Math.round((done / sched) * 100);
}

export function compliance(
  workouts: Array<{ scheduledOn: string; completedAt: string | null }>,
  today: string,
  days: number
): { done: number; scheduled: number; pct: number | null } {
  const from = addDays(today, -days + 1);
  let done = 0;
  let scheduled = 0;
  for (const w of workouts) {
    if (w.scheduledOn < from || w.scheduledOn > today) continue;
    if (w.completedAt) {
      done++;
      scheduled++;
    } else if (w.scheduledOn < today) {
      scheduled++;
    }
  }
  return { done, scheduled, pct: compliancePct(done, scheduled) };
}

export function pasteOffsets(sourceDates: string[], targetDate: string): string[] {
  if (sourceDates.length === 0) return [];
  const min = sourceDates.reduce((m, d) => (d < m ? d : m));
  return sourceDates.map((d) => addDays(targetDate, diffDays(min, d)));
}

function sortWorkouts<T extends { scheduledOn: string; position: number }>(list: T[]): T[] {
  return [...list].sort((a, b) => compareIso(a.scheduledOn, b.scheduledOn) || a.position - b.position);
}

export function groupByDate<T extends { scheduledOn: string; position: number }>(
  workouts: T[]
): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const w of sortWorkouts(workouts)) {
    const list = map.get(w.scheduledOn);
    if (list) list.push(w);
    else map.set(w.scheduledOn, [w]);
  }
  return map;
}

export function splitUpcomingPast<T extends { scheduledOn: string; position: number }>(
  workouts: T[],
  today: string
): { upcoming: T[]; past: T[] } {
  const sorted = sortWorkouts(workouts);
  return {
    upcoming: sorted.filter((w) => w.scheduledOn >= today),
    past: sorted.filter((w) => w.scheduledOn < today).reverse()
  };
}
