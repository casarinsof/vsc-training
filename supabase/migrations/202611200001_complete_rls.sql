-- Completa le policy RLS mancanti.
-- Le funzioni helper sono SECURITY DEFINER per evitare ricorsioni tra le policy
-- di programs, program_assignments e workouts.

create or replace function public.is_program_coach(p_program_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.programs p
    where p.id = p_program_id and p.coach_id = auth.uid()
  );
$$;

create or replace function public.is_program_athlete(p_program_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.program_assignments pa
    where pa.program_id = p_program_id
      and pa.athlete_id = auth.uid()
      and pa.active
  );
$$;

create or replace function public.is_athlete_coach(p_athlete_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.coach_athletes ca
    where ca.athlete_id = p_athlete_id and ca.coach_id = auth.uid()
  );
$$;

create or replace function public.is_workout_participant(p_workout_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.workouts w
    where w.id = p_workout_id
      and (public.is_program_coach(w.program_id) or public.is_program_athlete(w.program_id))
  );
$$;

revoke all on function public.is_program_coach(uuid) from public;
revoke all on function public.is_program_athlete(uuid) from public;
revoke all on function public.is_athlete_coach(uuid) from public;
revoke all on function public.is_workout_participant(uuid) from public;
grant execute on function public.is_program_coach(uuid) to anon, authenticated;
grant execute on function public.is_program_athlete(uuid) to anon, authenticated;
grant execute on function public.is_athlete_coach(uuid) to anon, authenticated;
grant execute on function public.is_workout_participant(uuid) to anon, authenticated;

-- profiles: coach e atleta si vedono a vicenda.
create policy "il coach legge i profili dei suoi atleti"
  on public.profiles for select
  using (public.is_athlete_coach(id));

create policy "l'atleta legge il profilo del suo coach"
  on public.profiles for select
  using (
    exists (
      select 1 from public.coach_athletes ca
      where ca.athlete_id = auth.uid() and ca.coach_id = profiles.id
    )
  );

-- programs: l'atleta legge i programmi assegnati.
create policy "l'atleta legge i programmi assegnati"
  on public.programs for select
  using (public.is_program_athlete(id));

-- program_assignments
create policy "il coach gestisce le assegnazioni"
  on public.program_assignments for all
  using (public.is_program_coach(program_id))
  with check (public.is_program_coach(program_id) and public.is_athlete_coach(athlete_id));

create policy "l'atleta legge le proprie assegnazioni"
  on public.program_assignments for select
  using (athlete_id = auth.uid());

-- workouts
create policy "il coach gestisce gli allenamenti"
  on public.workouts for all
  using (public.is_program_coach(program_id))
  with check (public.is_program_coach(program_id));

create policy "l'atleta legge gli allenamenti assegnati"
  on public.workouts for select
  using (public.is_program_athlete(program_id));

-- workout_blocks: sostituisce la policy di lettura basata su join annidati.
drop policy if exists "blocchi visibili ai partecipanti" on public.workout_blocks;
create policy "blocchi visibili ai partecipanti"
  on public.workout_blocks for select
  using (public.is_workout_participant(workout_id));

drop policy if exists "blocchi gestiti dal coach" on public.workout_blocks;
create policy "blocchi gestiti dal coach"
  on public.workout_blocks for all
  using (
    exists (
      select 1 from public.workouts w
      where w.id = workout_blocks.workout_id and public.is_program_coach(w.program_id)
    )
  )
  with check (
    exists (
      select 1 from public.workouts w
      where w.id = workout_blocks.workout_id and public.is_program_coach(w.program_id)
    )
  );

-- program_weeks: stesse regole tramite helper.
drop policy if exists "settimane leggibili ai partecipanti" on public.program_weeks;
create policy "settimane leggibili ai partecipanti"
  on public.program_weeks for select
  using (public.is_program_coach(program_id) or public.is_program_athlete(program_id));

drop policy if exists "settimane gestite dal coach" on public.program_weeks;
create policy "settimane gestite dal coach"
  on public.program_weeks for all
  using (public.is_program_coach(program_id))
  with check (public.is_program_coach(program_id));

-- block_results: l'atleta scrive solo sui blocchi dei programmi assegnati.
drop policy if exists "risultati gestiti dall'atleta" on public.block_results;
create policy "risultati gestiti dall'atleta"
  on public.block_results for all
  using (auth.uid() = athlete_id)
  with check (
    auth.uid() = athlete_id
    and exists (
      select 1 from public.workout_blocks b
      where b.id = block_results.block_id and public.is_workout_participant(b.workout_id)
    )
  );

-- workout_comments: lettura e scrittura solo per i partecipanti.
drop policy if exists "commenti visibili ai partecipanti" on public.workout_comments;
create policy "commenti visibili ai partecipanti"
  on public.workout_comments for select
  using (public.is_workout_participant(workout_id));

drop policy if exists "commenti scritti dall'autore" on public.workout_comments;
create policy "commenti scritti dall'autore"
  on public.workout_comments for insert
  with check (auth.uid() = author_id and public.is_workout_participant(workout_id));

-- workout_logs
create policy "l'atleta gestisce i propri log"
  on public.workout_logs for all
  using (athlete_id = auth.uid())
  with check (athlete_id = auth.uid() and public.is_workout_participant(workout_id));

create policy "il coach legge i log dei suoi atleti"
  on public.workout_logs for select
  using (public.is_athlete_coach(athlete_id));

-- measurements
create policy "l'atleta gestisce le proprie misure"
  on public.measurements for all
  using (athlete_id = auth.uid())
  with check (athlete_id = auth.uid());

create policy "il coach legge le misure dei suoi atleti"
  on public.measurements for select
  using (public.is_athlete_coach(athlete_id));

-- conversations / messages
create policy "il coach apre conversazioni con i suoi atleti"
  on public.conversations for insert
  with check (coach_id = auth.uid() and public.is_athlete_coach(athlete_id));

create policy "i partecipanti segnano i messaggi come letti"
  on public.messages for update
  using (
    exists (
      select 1 from public.conversations c
      where c.id = conversation_id and auth.uid() in (c.coach_id, c.athlete_id)
    )
  );

-- Indici a supporto delle policy.
create index if not exists program_assignments_program_idx on public.program_assignments (program_id);
create index if not exists program_assignments_athlete_idx on public.program_assignments (athlete_id);
create index if not exists workouts_program_idx on public.workouts (program_id, week_number, day_number);
create index if not exists programs_coach_idx on public.programs (coach_id);
