"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Activity, CalendarDays, ChevronLeft, Dumbbell, Repeat, XCircle } from "lucide-react";
import { Avatar } from "@/components/AthletesRoster";
import { AssignProgramDialog } from "@/components/AssignProgramDialog";
import type { AthleteDetailData } from "@/lib/athlete-repository";
import {
  athleteStatusLabels,
  currentWeek,
  editableStatuses,
  formatDate,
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
  const [editingDate, setEditingDate] = useState(false);
  const [date, setDate] = useState(athlete.assignment?.startsOn ?? "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  async function run(action: () => Promise<void>, okText: string) {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      setMessage({ type: "ok", text: okText });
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
          <Dumbbell size={15} /> Programma
        </button>
        <button role="tab" aria-selected={tab === "attivita"} className={tab === "attivita" ? "active" : ""} onClick={() => setTab("attivita")}>
          <Activity size={15} /> Attività
        </button>
      </div>

      {tab === "programma" && (
        <section className="panel">
          {a ? (
            <div className="assignment">
              <div className="assignment-main">
                <p className="eyebrow">PROGRAMMA ATTIVO</p>
                <h2>{a.programName}</h2>
                <dl>
                  <div><dt>Inizio</dt><dd>{formatDate(a.startsOn)}</dd></div>
                  <div>
                    <dt>Settimana</dt>
                    <dd>
                      {week === 0
                        ? "Non ancora iniziato"
                        : a.durationWeeks
                          ? week > a.durationWeeks
                            ? `Concluso (${a.durationWeeks} sett.)`
                            : `${week} di ${a.durationWeeks}`
                          : `${week}`}
                    </dd>
                  </div>
                </dl>
                {editingDate ? (
                  <div className="inline-form">
                    <input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Nuova data di inizio" />
                    <button
                      className="primary-button"
                      disabled={busy || !date}
                      onClick={() =>
                        run(async () => {
                          await send(`/api/athletes/${athlete.id}/assignment`, "PATCH", { startsOn: date });
                          setEditingDate(false);
                        }, "Data di inizio aggiornata")
                      }
                    >
                      Salva
                    </button>
                    <button className="secondary-button" onClick={() => setEditingDate(false)}>Annulla</button>
                  </div>
                ) : null}
              </div>
              <div className="assignment-actions">
                <button className="secondary-button" onClick={() => setAssigning(true)}><Repeat size={15} /> Cambia programma</button>
                <button className="secondary-button" onClick={() => setEditingDate(true)}><CalendarDays size={15} /> Cambia data</button>
                <button
                  className="secondary-button danger"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm("Concludere il programma di questo atleta da oggi?")) {
                      run(() => send(`/api/athletes/${athlete.id}/assignment`, "DELETE"), "Programma concluso");
                    }
                  }}
                >
                  <XCircle size={15} /> Concludi
                </button>
              </div>
            </div>
          ) : (
            <div className="inline-empty">
              <Dumbbell size={34} />
              <h3>Nessun programma assegnato</h3>
              <p>Assegna un programma per far comparire gli allenamenti nell’app di {athlete.name.split(" ")[0]}.</p>
              <button className="primary-button" onClick={() => setAssigning(true)}>Assegna programma</button>
            </div>
          )}
        </section>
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
          onDone={(text) => setMessage({ type: "ok", text })}
        />
      )}
    </>
  );
}
