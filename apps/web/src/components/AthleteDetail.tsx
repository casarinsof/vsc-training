"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Activity, CalendarDays, ChevronLeft, Repeat, XCircle } from "lucide-react";
import { Avatar } from "@/components/AthletesRoster";
import { AthleteCalendar } from "@/components/AthleteCalendar";
import { AssignProgramDialog } from "@/components/AssignProgramDialog";
import type { AthleteDetailData } from "@/lib/athlete-repository";
import {
  athleteStatusLabels,
  currentWeek,
  editableStatuses,
  formatDate,
  isoDate,
  relativeTime,
  type AthleteStatus
} from "@/lib/athlete-types";

async function send(url: string, method: string, body?: unknown): Promise<void> {
  const response = await fetch(url, {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const data = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
  if (!response.ok || !data.ok) throw new Error(data.error ?? "Operazione non riuscita");
}

export function AthleteDetail({ athlete }: { athlete: AthleteDetailData }) {
  const router = useRouter();
  const [tab, setTab] = useState<"programma" | "attivita">("programma");
  const [goal, setGoal] = useState(athlete.goal);
  const [savedGoal, setSavedGoal] = useState(athlete.goal);
  const [status, setStatus] = useState<AthleteStatus>(athlete.status);
  const [assigning, setAssigning] = useState(false);
  const [calendarKey, setCalendarKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  async function run(action: () => Promise<void>, okText: string) {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      setMessage({ type: "ok", text: okText });
      setCalendarKey((k) => k + 1);
      router.refresh();
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "Operazione non riuscita" });
    } finally {
      setBusy(false);
    }
  }

  async function changeStatus(next: AthleteStatus) {
    const previous = status;
    setStatus(next);
    setBusy(true);
    setMessage(null);
    try {
      await send(`/api/athletes/${athlete.id}`, "PATCH", { status: next });
      setMessage({ type: "ok", text: "Stato aggiornato" });
    } catch (error) {
      setStatus(previous);
      setMessage({ type: "error", text: error instanceof Error ? error.message : "Salvataggio non riuscito" });
    } finally {
      setBusy(false);
    }
  }

  async function saveGoal() {
    if (goal.trim() === savedGoal) return;
    await run(async () => {
      await send(`/api/athletes/${athlete.id}`, "PATCH", { goal });
      setSavedGoal(goal.trim());
    }, "Obiettivo salvato");
  }

  const a = athlete.assignment;
  const week = a ? currentWeek(a.startsOn) : 0;

  return (
    <>
      <Link href="/atleti" className="back-link">
        <ChevronLeft size={16} /> Tutti gli atleti
      </Link>

      <header className="athlete-head">
        <span className="athlete-head-avatar"><Avatar name={athlete.name} url={athlete.avatarUrl} /></span>
        <div className="athlete-head-main">
          <h1>{athlete.name}</h1>
          {athlete.email ? <p className="muted">{athlete.email}</p> : null}
          <label className="goal-field">
            <span>Obiettivo</span>
            <input
              value={goal}
              maxLength={300}
              placeholder="Aggiungi un obiettivo"
              onChange={(e) => setGoal(e.target.value)}
              onBlur={saveGoal}
              onKeyDown={(e) => e.key === "Enter" && (e.currentTarget.blur())}
            />
          </label>
        </div>
        <label className="status-field">
          <span>Stato</span>
          <select value={status} disabled={busy} onChange={(e) => changeStatus(e.target.value as AthleteStatus)}>
            {editableStatuses.map((s) => (
              <option key={s} value={s}>{athleteStatusLabels[s]}</option>
            ))}
          </select>
        </label>
      </header>

      {message ? (
        <p className={message.type === "ok" ? "form-ok" : "form-error"} role={message.type === "error" ? "alert" : "status"}>
          {message.text}
        </p>
      ) : null}

      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === "programma"} className={tab === "programma" ? "active" : ""} onClick={() => setTab("programma")}>
          <CalendarDays size={15} /> Calendario
        </button>
        <button role="tab" aria-selected={tab === "attivita"} className={tab === "attivita" ? "active" : ""} onClick={() => setTab("attivita")}>
          <Activity size={15} /> Attività
        </button>
      </div>

      {tab === "programma" && (
        <>
          <section className="assignment-bar">
            {a ? (
              <div className="assignment-main">
                <p className="eyebrow">PROGRAMMA ATTUALE</p>
                <strong>{a.programName}</strong>
                <span className="muted">
                  Dal {formatDate(a.startsOn)} ·{" "}
                  {week === 0
                    ? "non ancora iniziato"
                    : a.durationWeeks
                      ? week > a.durationWeeks
                        ? `concluso (${a.durationWeeks} sett.)`
                        : `settimana ${week} di ${a.durationWeeks}`
                      : `settimana ${week}`}
                </span>
              </div>
            ) : (
              <div className="assignment-main">
                <p className="eyebrow">PROGRAMMA ATTUALE</p>
                <span className="muted">Nessun programma assegnato. Puoi comunque aggiungere allenamenti al calendario.</span>
              </div>
            )}
            <div className="assignment-actions">
              <button className="secondary-button" onClick={() => setAssigning(true)}>
                <Repeat size={15} /> {a ? "Cambia programma" : "Assegna programma"}
              </button>
              {a ? (
                <button
                  className="secondary-button danger"
                  disabled={busy}
                  onClick={() => {
                    if (
                      window.confirm(
                        "Concludere il programma di questo atleta da oggi? Gli allenamenti futuri non ancora registrati del programma verranno rimossi."
                      )
                    ) {
                      run(
                        () => send(`/api/athletes/${athlete.id}/assignment?today=${isoDate(new Date())}`, "DELETE"),
                        "Programma concluso"
                      );
                    }
                  }}
                >
                  <XCircle size={15} /> Concludi
                </button>
              ) : null}
            </div>
          </section>
          <AthleteCalendar key={calendarKey} athleteId={athlete.id} athleteName={athlete.name} />
        </>
      )}

      {tab === "attivita" && (
        <section className="panel">
          {athlete.activity.length === 0 ? (
            <div className="inline-empty">
              <Activity size={34} />
              <h3>Ancora nessuna attività</h3>
              <p>Quando l’atleta completerà allenamenti o blocchi, li vedrai qui.</p>
            </div>
          ) : (
            <ol className="feed">
              {athlete.activity.map((item) => (
                <li key={item.id}>
                  <i className={`feed-dot ${item.kind}`} />
                  <div>
                    <p className="feed-title">
                      <strong>{item.title}</strong>
                      {item.subtitle ? <span> · {item.subtitle}</span> : null}
                      {item.rpe !== null ? <em className="rpe">RPE {item.rpe.toString().replace(".", ",")}</em> : null}
                    </p>
                    {item.text ? <p className="feed-text">“{item.text}”</p> : null}
                  </div>
                  <small title={formatDate(item.at)}>{relativeTime(item.at)}</small>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}

      {assigning && (
        <AssignProgramDialog
          programs={athlete.options.programs}
          athletes={athlete.options.athletes}
          athleteId={athlete.id}
          lockAthlete
          programId={a?.programId}
          onClose={() => setAssigning(false)}
          onDone={(text) => {
            setMessage({ type: "ok", text });
            setCalendarKey((k) => k + 1);
          }}
        />
      )}
    </>
  );
}
