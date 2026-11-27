import Link from "next/link";
import { Check, ChevronRight, X } from "lucide-react";
import type { DashboardData } from "@/lib/dashboard-repository";
import { relativeTime } from "@/lib/athlete-types";

const statusLabels = { completed: "Completato", missed: "Saltato", upcoming: "In programma" } as const;

function longDate(): string {
  const text = new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", weekday: "long", day: "numeric", month: "long" }).format(new Date());
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function DashboardView({ data, coachName, unreadMessages = 0 }: { data: DashboardData | null; coachName: string; unreadMessages?: number }) {
  const first = coachName.split(/\s+/)[0] || "Coach";
  return (
    <>
      <header className="page-header">
        <div>
          <p className="eyebrow">{longDate().toUpperCase()}</p>
          <h1>Bentornato, {first}.</h1>
          <p>Ecco cosa succede oggi tra i tuoi atleti.</p>
          {unreadMessages > 0 ? (
            <p className="dash-unread">
              <Link href="/messaggi">{unreadMessages === 1 ? "1 messaggio non letto" : `${unreadMessages} messaggi non letti`}</Link>
            </p>
          ) : null}
        </div>
        <Link href="/programmi" className="secondary-button">Vai ai programmi</Link>
      </header>

      {!data ? (
        <section className="panel empty-state">
          <h2>Dati non disponibili</h2>
          <p>Non riesco a caricare i dati della dashboard. Ricarica la pagina tra qualche istante.</p>
        </section>
      ) : (
        <>
          <section className="metrics">
            <article>
              <span>OGGI</span>
              <strong>{data.today.completed}/{data.today.scheduled}</strong>
              <small>allenamenti completati</small>
            </article>
            <article>
              <span>QUESTA SETTIMANA</span>
              <strong>{data.week.completed}/{data.week.scheduled}</strong>
              <small>completati · {data.week.missed} {data.week.missed === 1 ? "saltato" : "saltati"}</small>
            </article>
            <article>
              <span>ADERENZA MEDIA 30 GIORNI</span>
              <strong>{data.avgCompliance30 === null ? "—" : `${data.avgCompliance30}%`}</strong>
              <small>media degli atleti</small>
            </article>
            <article>
              <span>ATLETI ATTIVI</span>
              <strong>{data.athletesCount}</strong>
              <small>{data.invitesPending === 1 ? "1 invito in attesa" : `${data.invitesPending} inviti in attesa`}</small>
            </article>
          </section>

          <div className="dashboard-grid">
            <div className="side-stack dash-main">
              <section className="panel">
                <div className="panel-title">
                  <div><h2>Oggi</h2><p>Allenamenti previsti per oggi</p></div>
                  <Link href="/calendario">Agenda <ChevronRight size={16} /></Link>
                </div>
                {data.today.entries.length === 0 ? (
                  <p className="muted">Oggi nessun atleta ha un allenamento in programma.</p>
                ) : (
                  <ul className="dash-list">
                    {data.today.entries.map((e) => (
                      <li key={e.workout.id}>
                        <Link href={`/atleti/${e.athleteId}?data=${e.workout.scheduledOn}`}>
                          <i className="ag-av">{e.initials}</i>
                          <span className="dash-text"><strong>{e.athleteName}</strong><small>{e.workout.title || "Senza titolo"}</small></span>
                          <span className={`dash-status ${e.status}`}>
                            {e.status === "completed" ? <Check size={12} /> : e.status === "missed" ? <X size={12} /> : null}
                            {statusLabels[e.status]}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="panel">
                <div className="panel-title"><div><h2>Ultime attività</h2><p>Quello che hanno fatto gli atleti di recente</p></div></div>
                {data.recentActivity.length === 0 ? (
                  <p className="muted">Ancora nessuna attività negli ultimi giorni.</p>
                ) : (
                  <ul className="dash-list">
                    {data.recentActivity.map((a) => (
                      <li key={a.id}>
                        <Link href={`/atleti/${a.athleteId}`}>
                          <i className="ag-av">{a.initials}</i>
                          <span className="dash-text">
                            {a.kind === "session" ? (
                              <>
                                <strong>{a.athleteName} ha completato {a.title}{a.sessionRpe !== null ? ` · RPE ${String(a.sessionRpe).replace(".", ",")}` : ""}</strong>
                                {a.feedback ? <small>“{a.feedback}”</small> : null}
                              </>
                            ) : (
                              <>
                                <strong>{a.athleteName} · {a.title} ({a.workoutTitle})</strong>
                                {a.result ? <small>“{a.result}”</small> : null}
                              </>
                            )}
                          </span>
                          <small className="dash-time">{relativeTime(a.at)}</small>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            <aside className="side-stack">
              <section className="panel">
                <div className="panel-title"><div><h2>Da seguire</h2><p>Atleti che hanno bisogno di attenzione</p></div></div>
                {data.needsAttention.length === 0 ? (
                  <p className="muted">Nessuno da seguire: tutti in linea con il programma.</p>
                ) : (
                  <ul className="dash-list">
                    {data.needsAttention.map((a) => (
                      <li key={a.athleteId}>
                        <Link href={`/atleti/${a.athleteId}`}>
                          <i className="ag-av">{a.initials}</i>
                          <span className="dash-text"><strong>{a.name}</strong><small>{a.reason}</small></span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="panel">
                <div className="panel-title"><div><h2>Senza allenamenti</h2><p>Nessun allenamento nei prossimi 7 giorni</p></div></div>
                {data.upcomingWithoutProgram.length === 0 ? (
                  <p className="muted">Tutti gli atleti hanno allenamenti in programma.</p>
                ) : (
                  <ul className="dash-list">
                    {data.upcomingWithoutProgram.map((a) => (
                      <li key={a.athleteId}>
                        <Link href={`/atleti/${a.athleteId}`}>
                          <i className="ag-av">{a.initials}</i>
                          <span className="dash-text"><strong>{a.name}</strong></span>
                          <span className="dash-link">Assegna programma</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </aside>
          </div>
        </>
      )}
    </>
  );
}
