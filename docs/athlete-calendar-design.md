# Design: calendario allenamenti per atleta (modello TrueCoach)

Stato: approvato. Dati solo locali (nessuna produzione): nessun backfill, basta `supabase db reset` + nuovo seed.

## Decisioni prodotto
- Coach (web): elenco clienti con nome, prossima scadenza / ultima attività, aderenza % a 7/30/90 giorni. Calendario mensile per atleta (griglia Lun–Dom) con allenamenti su date concrete e stato (completato / saltato / in programma) + risultati. Azioni per giorno: aggiungi, copia/incolla, elimina; apri allenamento e modifica blocchi SOLO per quell'atleta. Assegnare un programma = copiarne gli allenamenti sul calendario dell'atleta da una data. I programmi (ProgramEditor) restano libreria di modelli.
- Atleta (mobile): tab Allenamenti (segmento Prossimi/Passati; card giorno con data, titolo, blocchi A/B/C, badge ✓/✗; Passati con navigazione per mese; tap → dettaglio con registrazione), Progressi (storico + aderenza), Messaggi, Profilo. "Oggi" e "Programma" confluiscono in Allenamenti.
- Registrazione: testo libero per blocco + spunta fatto; sessione con RPE + feedback.

## 1. Modello dati (opzione B: tabelle nuove per atleta)
Template (`programs`, `program_weeks`, `workouts`, `workout_blocks`) invariati.

```sql
create table public.athlete_workouts (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.profiles(id) on delete cascade,
  coach_id   uuid not null references public.profiles(id) on delete cascade,
  scheduled_on date not null,
  position int not null default 0,
  title text not null default '',
  description text not null default '',
  assignment_id     uuid references public.program_assignments(id) on delete set null,
  source_program_id uuid references public.programs(id) on delete set null,
  source_workout_id uuid references public.workouts(id) on delete set null,
  started_at timestamptz,
  completed_at timestamptz,
  session_rpe numeric(3,1) check (session_rpe between 0 and 10),
  athlete_feedback text not null default '',
  duration_minutes int check (duration_minutes > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index athlete_workouts_cal_idx on public.athlete_workouts (athlete_id, scheduled_on, position);
create index athlete_workouts_assignment_idx on public.athlete_workouts (assignment_id) where completed_at is null;
create index athlete_workouts_coach_idx on public.athlete_workouts (coach_id, scheduled_on);

create table public.athlete_workout_blocks (
  id uuid primary key default gen_random_uuid(),
  athlete_workout_id uuid not null references public.athlete_workouts(id) on delete cascade,
  position int not null default 0,
  title text not null default '',
  kind text not null default 'single' check (kind in ('single','superset','circuit')),
  instructions text not null default '',
  rpe smallint check (rpe between 1 and 10),
  notes text not null default '',
  video_url text,
  result text not null default '',
  completed boolean not null default false,
  result_at timestamptz,
  created_at timestamptz not null default now()
);
create index athlete_workout_blocks_idx on public.athlete_workout_blocks (athlete_workout_id, position);

alter table public.workout_comments
  alter column workout_id drop not null,
  add column athlete_workout_id uuid references public.athlete_workouts(id) on delete cascade,
  add constraint workout_comments_target_chk check (num_nonnulls(workout_id, athlete_workout_id) = 1);
create index workout_comments_aw_idx on public.workout_comments (athlete_workout_id, created_at);
```
- Nessun unique su (athlete_id, scheduled_on, position): ordinamento `position, created_at`.
- Stato derivato, mai salvato, con `today` passato dal client (data locale): `completed` se `completed_at` non null; `missed` se `scheduled_on < today` e non completato; altrimenti `upcoming` (oggi incluso).
- `workout_logs` / `block_results` restano solo come storico legacy (nessuna nuova scrittura).
- `save_block_result` imposta `completed_at` quando tutti i blocchi sono `completed`.
- Copia "sostituibile" = `assignment_id` = assegnazione precedente AND `scheduled_on >= cutoff` AND `completed_at is null` AND nessun blocco con `result_at`. Lo storico completato/parzialmente registrato non si tocca mai. Le copie modificate dal coach vengono comunque sostituite (avviso in UI).

## 2. RLS e RPC
```sql
alter table athlete_workouts enable row level security;
alter table athlete_workout_blocks enable row level security;
create policy "coach gestisce calendario" on athlete_workouts for all
  using (is_athlete_coach(athlete_id)) with check (is_athlete_coach(athlete_id) and coach_id = auth.uid());
create policy "atleta legge calendario" on athlete_workouts for select using (athlete_id = auth.uid());
-- helper SECURITY DEFINER: is_athlete_workout_coach(p_id), is_athlete_workout_owner(p_id)
create policy "coach gestisce blocchi atleta" on athlete_workout_blocks for all
  using (is_athlete_workout_coach(athlete_workout_id)) with check (is_athlete_workout_coach(athlete_workout_id));
create policy "atleta legge blocchi" on athlete_workout_blocks for select using (is_athlete_workout_owner(athlete_workout_id));
```
- Atleta: nessuna policy di scrittura; scrive solo via RPC.
- Coach: azioni su singola riga via RLS (aggiungi, sposta `scheduled_on/position`, rinomina, elimina, sostituisci blocchi).
- `workout_comments`: aggiungere ramo `athlete_workout_id is not null and (is_athlete_workout_owner(..) or is_athlete_workout_coach(..))`.

RPC (tutte `security definer`, `set search_path=public`, controllo `auth.uid()`, revoke public/anon, grant authenticated):
| RPC | Comportamento |
|---|---|
| `_materialize_assignment(p_assignment_id) returns int` (interna, NON concessa) | una riga `athlete_workouts` per workout del template, data = `starts_on + (week_number-1)*7 + (day_number-1)`, `position = sort_order`; copia i blocchi. Usata anche dal seed. |
| `assign_program(p_program_id, p_athlete_ids uuid[], p_starts_on date, p_today date)` (riscrittura) | check `is_program_coach` + `is_athlete_coach` per atleta (status ≠ invitato); per l'assegnazione attiva precedente: elimina copie sostituibili con `scheduled_on >= greatest(p_starts_on, p_today)`, poi `active=false, ends_on=p_starts_on-1`; inserisce la nuova + `_materialize_assignment`. Una transazione; resta l'indice unico parziale. |
| `end_assignment(p_athlete_id, p_today)` | elimina copie sostituibili con `scheduled_on > p_today`; assegnazione inattiva. |
| `update_assignment_start` | eliminata. |
| `copy_athlete_workouts(p_ids uuid[], p_target_athlete uuid, p_target_date date) returns setof uuid` | sorgente visibile al coach, target `is_athlete_coach`; più giorni incollati relativi alla data minima; log azzerati, `assignment_id` null, `source_*` mantenuti. |
| `add_template_workout(p_workout_id, p_athlete_id, p_date)` | aggiunge un workout della libreria. |
| `save_block_result(p_block_id, p_result text, p_completed bool)` | solo atleta proprietario; `result_at=now()`; auto-completa. |
| `complete_workout(p_id, p_rpe, p_feedback, p_duration)` / `reopen_workout(p_id)` | solo atleta. |
| `coach_client_summary(p_athlete_ids uuid[], p_today date) returns table(athlete_id, c7_done, c7_sched, c30_done, c30_sched, c90_done, c90_sched, next_due date, last_completed_at timestamptz)` | sostituisce `athlete_last_activity`. Finestra N = `scheduled_on ∈ [today-N+1, today]`; gli allenamenti di OGGI entrano nel denominatore solo se completati. Filtra `is_athlete_coach`. |

## 3. Seed
Programma template ≥4 settimane × 3 giorni (Lun/Mer/Ven), 2–4 blocchi ciascuno. Assegnato a Elena con `starts_on = date_trunc('week', current_date)::date - 14` + `_materialize_assignment`. Settimana 1 completata (risultati, RPE, feedback); settimana 2: uno completato, uno saltato, uno parziale; settimana corrente: misto passati + oggi/futuri; due settimane future. Un allenamento extra del coach (`assignment_id` null) e un secondo allenamento nello stesso giorno (test `position`). Marco: collegato, senza programma (o breve).

## 4. Shared (`packages/shared/src/calendar.ts`)
`addDays`, `isoDate`, `parseIso`, `monthGrid(year, month)` (Lun-first 6×7), `templateDate(startsOn, week, day)`, `workoutStatus(w, today)`, `compliance(workouts, today, days)` (stessa regola SQL; 0/0 → null = "—"), `blockLetter(i)` (A..Z, AA), `pasteOffsets(sourceDates, targetDate)`. Tipi: `AthleteWorkout`, `AthleteWorkoutBlock`, `CalendarStatus`, `ClientSummary`. Test `calendar.test.ts`.

## 5. Lane
- L1 DB/RPC/seed — `supabase/migrations/202611210001_athlete_calendar.sql`, `supabase/seed.sql`.
- L2 shared — `packages/shared/src/calendar.ts`, `calendar.test.ts`, export in `index.ts`.
- L5 web dati/route — `apps/web/src/lib/{athlete-repository,calendar-repository,athlete-types,api-guard}.ts`, `apps/web/src/app/api/**`: roster da `coach_client_summary`; `api/athletes/assign` (invia today), `api/athletes/[id]/assignment` (solo DELETE), `GET api/athletes/[id]/calendar?from&to`, `POST api/athlete-workouts` (vuoto o da template), `PATCH/DELETE api/athlete-workouts/[id]`, `PUT api/athlete-workouts/[id]/blocks`, `POST api/athlete-workouts/copy`.
- L3 web UI — `AthletesRoster`, `AthleteDetail`, nuovi `AthleteCalendar`, `AthleteWorkoutEditor`, `BlockListEditor` (estratto da `ProgramEditor`), `AssignProgramDialog` (avviso sostituzione), `app/[[...section]]/page.tsx`.
- L4 mobile — `app/(tabs)/*`, `app/workout/[id].tsx`, `lib/workouts-sync.ts` (sostituisce `program-sync.ts`), `components/WorkoutMedia.tsx`.

## Rischi
Fuso orario (today dal client); modifiche del coach perse alla riassegnazione (avviso); copie = snapshot del template (dirlo in UI); eliminare un allenamento registrato richiede conferma; L4 va rilasciata con L1; vincolo commenti → verificare insert in WorkoutMedia.

## Rimandato
Gruppi, drag-and-drop, risincronizzazione dal template, `update_assignment_start`, nascondere futuri all'atleta, fusi orari per utente, drop tabelle legacy, ricorrenze, export calendario.
