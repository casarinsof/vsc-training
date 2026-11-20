"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { isoDate, nextMondayIso, type AthleteOption, type ProgramOption } from "@/lib/athlete-types";

interface Props {
  programs: ProgramOption[];
  athletes: AthleteOption[];
  /** Pre-selected program (locks the select when `lockProgram`). */
  programId?: string;
  lockProgram?: boolean;
  athleteId?: string;
  lockAthlete?: boolean;
  onClose: () => void;
  onDone?: (message: string) => void;
}

export function AssignProgramDialog({
  programs,
  athletes,
  programId,
  lockProgram,
  athleteId,
  lockAthlete,
  onClose,
  onDone
}: Props) {
  const router = useRouter();
  const [program, setProgram] = useState(programId ?? programs[0]?.id ?? "");
  const [selected, setSelected] = useState<string[]>(athleteId ? [athleteId] : []);
  const [startsOn, setStartsOn] = useState(nextMondayIso());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const toggle = (id: string) =>
    setSelected((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id]));

  const visibleAthletes = lockAthlete ? athletes.filter((a) => a.id === athleteId) : athletes;
  const replacing = athletes.filter((a) => selected.includes(a.id) && a.hasActive).length;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!program || selected.length === 0 || !startsOn) {
      setError("Scegli programma, atleti e data di inizio.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/athletes/assign", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ programId: program, athleteIds: selected, startsOn, today: isoDate(new Date()) })
      });
      const body = (await response.json()) as { ok?: boolean; error?: string; count?: number };
      if (!response.ok || !body.ok) throw new Error(body.error ?? "Assegnazione non riuscita");
      onDone?.(body.count === 1 ? "Programma assegnato" : `Programma assegnato a ${body.count} atleti`);
      router.refresh();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Assegnazione non riuscita");
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="modal" role="dialog" aria-modal="true" aria-labelledby="assign-title" onSubmit={submit}>
        <div className="modal-head">
          <h2 id="assign-title">Assegna programma</h2>
          <button type="button" className="panel-toggle" onClick={onClose} aria-label="Chiudi">
            <X size={18} />
          </button>
        </div>

        {programs.length === 0 ? (
          <p className="muted">Non hai ancora programmi da assegnare. Creane uno dalla sezione Programmi.</p>
        ) : (
          <>
            <label className="field">
              Programma
              <select value={program} disabled={lockProgram} onChange={(e) => setProgram(e.target.value)}>
                {programs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.durationWeeks ? ` · ${p.durationWeeks} sett.` : ""}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              Data di inizio
              <input type="date" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} required />
              <small>Di default il prossimo lunedì.</small>
            </label>

            {!lockAthlete && (
              <fieldset className="field">
                <legend>Atleti</legend>
                {visibleAthletes.length === 0 ? (
                  <p className="muted">Nessun atleta attivo a cui assegnare.</p>
                ) : (
                  <div className="pick-list">
                    {visibleAthletes.map((a) => (
                      <label key={a.id}>
                        <input type="checkbox" checked={selected.includes(a.id)} onChange={() => toggle(a.id)} />
                        <span>{a.name}</span>
                        {a.hasActive ? <em>ha già un programma</em> : null}
                      </label>
                    ))}
                  </div>
                )}
              </fieldset>
            )}

            {replacing > 0 && (
              <p className="notice">
                {replacing === 1 ? "Il programma attivo di un atleta" : `I programmi attivi di ${replacing} atleti`} verrà
                concluso.
              </p>
            )}
            <p className="muted assign-note">
              Gli allenamenti del programma vengono copiati sul calendario dell’atleta: le modifiche fatte dopo al
              programma non si propagano. Gli allenamenti futuri non ancora registrati del programma attuale verranno
              sostituiti. Lo storico resta.
            </p>
          </>
        )}

        {error ? <p className="form-error" role="alert">{error}</p> : null}

        <div className="modal-actions">
          <button type="button" className="secondary-button" onClick={onClose}>
            Annulla
          </button>
          <button type="submit" className="primary-button" disabled={busy || programs.length === 0}>
            {busy ? "Assegno..." : "Assegna"}
          </button>
        </div>
      </form>
    </div>
  );
}
