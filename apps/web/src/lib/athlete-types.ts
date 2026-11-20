export type AthleteStatus = "invitato" | "attivo" | "in_pausa" | "concluso";

export const athleteStatusLabels: Record<AthleteStatus, string> = {
  invitato: "Invitato",
  attivo: "Attivo",
  in_pausa: "In pausa",
  concluso: "Concluso"
};

export const editableStatuses: AthleteStatus[] = ["attivo", "in_pausa", "concluso"];

export interface RosterAthlete {
  id: string;
  name: string;
  avatarUrl: string | null;
  goal: string;
  status: AthleteStatus;
  programName: string | null;
  /** Alias of lastCompletedAt (kept for existing components). */
  lastActivity: string | null;
  lastCompletedAt: string | null;
  nextDue: string | null;
  compliance: { d7: number | null; d30: number | null; d90: number | null };
  /** 7 booleans, oldest to today */
  week: boolean[];
}

export interface ProgramOption {
  id: string;
  name: string;
  durationWeeks: number;
}

export interface AthleteOption {
  id: string;
  name: string;
  hasActive: boolean;
}

export interface ActivityItem {
  id: string;
  kind: "workout" | "blocco";
  at: string;
  title: string;
  subtitle: string;
  text: string;
  rpe: number | null;
}

export interface ActiveAssignment {
  id: string;
  programId: string;
  programName: string;
  durationWeeks: number;
  startsOn: string;
}

export function isoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Next Monday strictly after today. */
export function nextMondayIso(from = new Date()): string {
  const date = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const delta = ((8 - date.getDay()) % 7) || 7;
  date.setDate(date.getDate() + delta);
  return isoDate(date);
}

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** 1-based current week from start date; 0 if not yet started. */
export function currentWeek(startsOn: string, today = new Date()): number {
  const start = new Date(`${startsOn}T00:00:00`);
  const now = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const days = Math.floor((now.getTime() - start.getTime()) / 86_400_000);
  return days < 0 ? 0 : Math.floor(days / 7) + 1;
}

export function formatDate(value: string): string {
  const date = new Date(value.length <= 10 ? `${value}T00:00:00` : value);
  return date.toLocaleDateString("it-IT", { day: "numeric", month: "short", year: "numeric" });
}

export function relativeTime(value: string | null): string {
  if (!value) return "Nessuna attività";
  const diff = Date.now() - new Date(value).getTime();
  const days = Math.floor(diff / 86_400_000);
  if (diff < 3_600_000) return "Meno di un’ora fa";
  if (days < 1) return `${Math.floor(diff / 3_600_000)} h fa`;
  if (days === 1) return "Ieri";
  if (days < 14) return `${days} giorni fa`;
  return formatDate(value);
}

export function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]!.toUpperCase())
      .join("") || "?"
  );
}

/** Today's calendar date (YYYY-MM-DD) in Europe/Rome. */
export function todayInRome(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Rome",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(now);
}
