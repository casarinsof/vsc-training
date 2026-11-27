"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Activity, CalendarDays, ChevronLeft, MessageSquare, Repeat, Settings2, XCircle } from "lucide-react";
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

export function AthleteDetail({ athlete, initialDate }: { athlete: AthleteDetailData; initialDate?: string }) {
  const router = useRouter();
  const [tab, setTab] = useState<"programma" | "attivita">("programma");
  const [goal, setGoal] = useState(athlete.goal);
  const [savedGoal, setSavedGoal] = useState(athlete.goal);
  const [status, setStatus] = useState<AthleteStatus>(athlete.status);
  const [assigning, setAssigning] = useState(false);
  const [calendarKey, setCalendarKey] = useState(0);
  const [info, setInfo] = useState(false);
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
    <div className="athlete-page">
      <header className="athlete-strip">
        <Link href="/atleti" className="strip-back" aria-label="Tutti gli atleti" title="Tutti gli atleti">
          <ChevronLeft size={18} />
        </Link>
        <Avatar name={athlete.name} url={athlete.avatarUrl} />
        <div className="strip-name">
          <strong>{athlete.name}</strong>
          <small>{goal || "Obiettivo non indicato"}</small>
        </div>
        <span className={`pill ${status}`}>{athleteStatusLabels[status]}</span>
        <div className="strip-program">
          {a ? (
            <>
              <strong>{a.programName}</strong>
              <small>
                {week === 0
                  ? "non ancora iniziato"
                  : a.durationWeeks
                    ? week > a.durationWeeks
                      ? `concluso (${a.durationWeeks} sett.)`
                      : `settimana ${week} di ${a.durationWeeks}`
                    : `settimana ${week}`}
              </small>
            </>
          ) : (
            <small>Nessun programma assegnato</small>
          )}
        </div>
        <div className="strip-actions">
          <button className="strip-btn" onClick={() => setAssigning(true)} title={a ? "Cambia programma" : "Assegna programma"}>
            <Repeat size={15} /> <span>{a ? "Cambia programma" : "Assegna programma"}</span>
          </button>
          {a ? (
            <button
              className="strip-btn danger"
              disabled={busy}
              title="Concludi programma"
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
              <XCircle size={15} /> <span>Concludi</span>
            </button>
          ) : null}
          <span className="strip-sep" />
          <Link href={`/messaggi?atleta=${athlete.id}`} className="strip-icon" title="Messaggi" aria-label={`Scrivi a ${athlete.name}`}>
            <MessageSquare size={17} />
          </Link>
          <div className="strip-pop-wrap">
            <button className="strip-icon" title="Dettagli atleta" aria-label="Dettagli atleta" aria-expanded={info} onClick={() => setInfo((v) => !v)}>
              <Settings2 size={17} />
            </button>
            {info ? (
              <div className="strip-pop">
                {athlete.email ? <p className="muted">{athlete.email}</p> : null}
                <label className="goal-field">
                  <span>Obiettivo</span>
                  <input
                    value={goal}
                    maxLength={300}
                    placeholder="Aggiungi un obiettivo"
                    onChange={(e) => setGoal(e.target.value)}
                    onBlur={saveGoal}
                    onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                  />
                </label>
                <label className="status-field">
                  <span>Stato</span>
                  <select value={status} disabled={busy} onChange={(e) => changeStatus(e.target.value as AthleteStatus)}>
                    {editableStatuses.map((s) => (
                      <option key={s} value={s}>{athleteStatusLabels[s]}</option>
                    ))}
                  </select>
                </label>
                {message ? (
                  <p className={message.type === "ok" ? "form-ok" : "form-error"} role={message.type === "error" ? "alert" : "status"}>
                    {message.text}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
          <button className={`strip-icon${tab === "programma" ? " active" : ""}`} title="Calendario" aria-label="Calendario" aria-pressed={tab === "programma"} onClick={() => setTab("programma")}>
            <CalendarDays size={17} />
          </button>
          <button className={`strip-icon${tab === "attivita" ? " active" : ""}`} title="Attività" aria-label="Attività" aria-pressed={tab === "attivita"} onClick={() => setTab("attivita")}>
            <Activity size={17} />
          </button>
        </div>
      </header>

      {!info && message ? (
        <p className={`strip-msg ${message.type === "ok" ? "form-ok" : "form-error"}`} role={message.type === "error" ? "alert" : "status"}>
          {message.text}
        </p>
      ) : null}

      {tab === "programma" && <AthleteCalendar athletes={athlete.options.athletes} key={calendarKey} initialDate={initialDate} athleteId={athlete.id} athleteName={athlete.name} />}

      {tab === "attivita" && (
        <section className="athlete-activity">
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
    </div>
  );
}
