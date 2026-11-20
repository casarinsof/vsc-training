"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MailPlus, Search, Users, X } from "lucide-react";
import { AthletesInvitePanel, type AthleteInviteItem } from "@/components/AthletesInvitePanel";
import { addDays, isoDate } from "@vsc-training/shared";
import {
  athleteStatusLabels,
  formatDate,
  initials,
  relativeTime,
  type AthleteStatus,
  type RosterAthlete
} from "@/lib/athlete-types";

const filters: Array<{ value: "tutti" | AthleteStatus; label: string }> = [
  { value: "tutti", label: "Tutti" },
  { value: "attivo", label: "Attivi" },
  { value: "in_pausa", label: "In pausa" },
  { value: "concluso", label: "Conclusi" },
  { value: "invitato", label: "Invitati" }
];

export function WeekDots({ week }: { week: boolean[] }) {
  const count = week.filter(Boolean).length;
  return (
    <span className="week-dots" title={`${count} giorni attivi negli ultimi 7`} aria-label={`${count} giorni attivi su 7`}>
      {week.map((on, i) => (
        <i key={i} className={on ? "on" : ""} />
      ))}
    </span>
  );
}

export function Avatar({ name, url }: { name: string; url: string | null }) {
  return (
    <span className={url ? "avatar avatar-photo" : "avatar"}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="avatar-img" src={url} alt="" />
      ) : (
        initials(name)
      )}
    </span>
  );
}

function Pct({ value, label }: { value: number | null; label: string }) {
  const tone = value === null ? "none" : value >= 80 ? "good" : value >= 50 ? "mid" : "low";
  return (
    <span className={`pct ${tone}`} title={`Aderenza ${label}`} aria-label={`Aderenza ${label}: ${value === null ? "nessun dato" : `${value}%`}`}>
      {value === null ? "—" : `${value}%`}
    </span>
  );
}

function NextBadge({ date, today }: { date: string | null; today: string }) {
  if (!date) return <span className="dim">—</span>;
  if (!today) return <span className="next-badge">{formatDate(date)}</span>;
  const label = date === today ? "Oggi" : date === addDays(today, 1) ? "Domani" : formatDate(date);
  return <span className={`next-badge${date === today ? " today" : ""}`}>{label}</span>;
}

export function AthletesRoster({
  athletes,
  invites,
  loadError
}: {
  athletes: RosterAthlete[];
  invites: AthleteInviteItem[];
  loadError: boolean;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"tutti" | AthleteStatus>("tutti");
  const [drawer, setDrawerState] = useState(false);
  const router = useRouter();
  const [today, setToday] = useState("");
  useEffect(() => setToday(isoDate(new Date())), []);
  const setDrawer = (open: boolean) => {
    setDrawerState(open);
    if (!open) router.refresh();
  };

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return athletes.filter(
      (a) => (filter === "tutti" || a.status === filter) && (!q || a.name.toLowerCase().includes(q))
    );
  }, [athletes, query, filter]);

  const pending = invites.filter((i) => i.status === "pending");

  return (
    <>
      <header className="page-header">
        <div>
          <p className="eyebrow">VSC TRAINING</p>
          <h1>Atleti</h1>
          <p>Tieni sotto controllo programma, attività e stato di ogni atleta.</p>
        </div>
        <button type="button" className="primary-button" onClick={() => setDrawer(true)}>
          <MailPlus size={18} /> Invita atleta
        </button>
      </header>

      <section className="panel roster">
        <div className="roster-tools">
          <label className="roster-search">
            <Search size={15} />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cerca per nome"
              aria-label="Cerca atleta per nome"
            />
          </label>
          <div className="chips" role="group" aria-label="Filtra per stato">
            {filters.map((f) => (
              <button
                key={f.value}
                type="button"
                className={filter === f.value ? "active" : ""}
                aria-pressed={filter === f.value}
                onClick={() => setFilter(f.value)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {loadError ? (
          <div className="inline-empty" role="alert">
            <p>Non riesco a caricare gli atleti. Ricarica la pagina tra qualche istante.</p>
          </div>
        ) : athletes.length === 0 ? (
          <div className="inline-empty">
            <Users size={34} />
            <h3>Nessun atleta per ora</h3>
            <p>Invita il tuo primo atleta: riceverà un link per accedere all’app.</p>
            <button type="button" className="primary-button" onClick={() => setDrawer(true)}>
              <MailPlus size={16} /> Invita atleta
            </button>
          </div>
        ) : visible.length === 0 ? (
          <div className="inline-empty">
            <h3>Nessun risultato</h3>
            <p>Prova con un altro nome o un altro filtro.</p>
          </div>
        ) : (
          <div className="roster-table" role="list">
            <div className="roster-row roster-head" aria-hidden="true">
              <span />
              <span>Atleta</span>
              <span>Prossimo allenamento</span>
              <span className="num">Aderenza 7g</span>
              <span className="num">30g</span>
              <span className="num">90g</span>
              <span>Ultimo completato</span>
              <span>Stato</span>
            </div>
            {visible.map((a) => (
              <Link key={a.id} href={`/atleti/${a.id}`} className="roster-row" role="listitem">
                <Avatar name={a.name} url={a.avatarUrl} />
                <span className="athlete-name">
                  <strong>{a.name}</strong>
                  <small>{a.goal || "Obiettivo non indicato"}</small>
                </span>
                <span className="cell">
                  <NextBadge date={a.nextDue} today={today} />
                </span>
                <Pct value={a.compliance.d7} label="7 giorni" />
                <Pct value={a.compliance.d30} label="30 giorni" />
                <Pct value={a.compliance.d90} label="90 giorni" />
                <span className="cell dim">{a.lastCompletedAt ? relativeTime(a.lastCompletedAt) : "—"}</span>
                <span className={`pill ${a.status}`}>{athleteStatusLabels[a.status]}</span>
              </Link>
            ))}
          </div>
        )}
      </section>

      {pending.length > 0 && (
        <section className="panel pending-invites">
          <div className="panel-title">
            <div>
              <h2>Inviti in attesa</h2>
              <p>{pending.length === 1 ? "1 invito non ancora accettato" : `${pending.length} inviti non ancora accettati`}</p>
            </div>
          </div>
          <ul>
            {pending.map((i) => (
              <li key={i.id}>
                <strong>{i.athlete_name || i.athlete_email}</strong>
                {i.athlete_name ? <small>{i.athlete_email}</small> : null}
              </li>
            ))}
          </ul>
        </section>
      )}

      {drawer && (
        <div className="drawer-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setDrawer(false)}>
          <aside className="drawer" role="dialog" aria-modal="true" aria-label="Invita atleta">
            <button type="button" className="panel-toggle drawer-close" onClick={() => setDrawer(false)} aria-label="Chiudi">
              <X size={18} />
            </button>
            <AthletesInvitePanel initialInvites={invites} />
          </aside>
        </div>
      )}
    </>
  );
}
