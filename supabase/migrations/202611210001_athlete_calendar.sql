-- Calendario allenamenti per atleta (vedi docs/athlete-calendar-design.md).

-- 1. Tabelle ----------------------------------------------------------------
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

create or replace function public.touch_athlete_workout()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
create trigger athlete_workouts_touch before update on public.athlete_workouts
  for each row execute function public.touch_athlete_workout();

alter table public.workout_comments
  alter column workout_id drop not null,
  add column athlete_workout_id uuid references public.athlete_workouts(id) on delete cascade,
  add constraint workout_comments_target_chk check (num_nonnulls(workout_id, athlete_workout_id) = 1);
create index workout_comments_aw_idx on public.workout_comments (athlete_workout_id, created_at);

-- 2. Helper e RLS -----------------------------------------------------------
create or replace function public.is_athlete_workout_coach(p_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.athlete_workouts aw
    join public.coach_athletes ca on ca.athlete_id = aw.athlete_id and ca.coach_id = auth.uid()
    where aw.id = p_id
  );
$$;

create or replace function public.is_athlete_workout_owner(p_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.athlete_workouts aw
    where aw.id = p_id and aw.athlete_id = auth.uid()
  );
$$;

revoke all on function public.is_athlete_workout_coach(uuid) from public;
revoke all on function public.is_athlete_workout_owner(uuid) from public;
grant execute on function public.is_athlete_workout_coach(uuid) to anon, authenticated;
grant execute on function public.is_athlete_workout_owner(uuid) to anon, authenticated;

alter table public.athlete_workouts enable row level security;
alter table public.athlete_workout_blocks enable row level security;

create policy "coach gestisce calendario" on public.athlete_workouts for all
  using (public.is_athlete_coach(athlete_id))
  with check (public.is_athlete_coach(athlete_id) and coach_id = auth.uid());
create policy "atleta legge calendario" on public.athlete_workouts for select
  using (athlete_id = auth.uid());

create policy "coach gestisce blocchi atleta" on public.athlete_workout_blocks for all
  using (public.is_athlete_workout_coach(athlete_workout_id))
  with check (public.is_athlete_workout_coach(athlete_workout_id));
create policy "atleta legge blocchi" on public.athlete_workout_blocks for select
  using (public.is_athlete_workout_owner(athlete_workout_id));

-- Commenti: ramo per gli allenamenti del calendario.
drop policy if exists "commenti visibili ai partecipanti" on public.workout_comments;
create policy "commenti visibili ai partecipanti"
  on public.workout_comments for select
  using (
    (workout_id is not null and public.is_workout_participant(workout_id))
    or (athlete_workout_id is not null
        and (public.is_athlete_workout_owner(athlete_workout_id)
             or public.is_athlete_workout_coach(athlete_workout_id)))
  );

drop policy if exists "commenti scritti dall'autore" on public.workout_comments;
create policy "commenti scritti dall'autore"
  on public.workout_comments for insert
  with check (
    auth.uid() = author_id
    and (
      (workout_id is not null and public.is_workout_participant(workout_id))
      or (athlete_workout_id is not null
          and (public.is_athlete_workout_owner(athlete_workout_id)
               or public.is_athlete_workout_coach(athlete_workout_id)))
    )
  );

-- Allegati: visibili solo se il commento è visibile; inseribili solo su commenti visibili.
drop policy if exists "allegati caricati dal proprietario" on public.media_attachments;
create policy "allegati caricati dal proprietario"
  on public.media_attachments for insert
  with check (
    auth.uid() = owner_id
    and exists (select 1 from public.workout_comments c where c.id = comment_id)
  );

-- 3. RPC --------------------------------------------------------------------
drop function if exists public.assign_program(uuid, uuid[], date);
drop function if exists public.update_assignment_start(uuid, date);
drop function if exists public.end_assignment(uuid);
drop function if exists public.athlete_last_activity(uuid[]);

-- Interna: copia i workout del template sul calendario dell'atleta.
create or replace function public._materialize_assignment(p_assignment_id uuid)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pa public.program_assignments;
  v_coach uuid;
  v_w record;
  v_new uuid;
  v_count int := 0;
begin
  select * into v_pa from program_assignments where id = p_assignment_id;
  if not found then
    raise exception 'assegnazione non trovata' using errcode = 'P0002';
  end if;
  select coach_id into v_coach from programs where id = v_pa.program_id;

  for v_w in
    select * from workouts where program_id = v_pa.program_id
    order by week_number, day_number, sort_order, id
  loop
    insert into athlete_workouts (athlete_id, coach_id, scheduled_on, position, title, description,
                                  assignment_id, source_program_id, source_workout_id)
    values (v_pa.athlete_id, v_coach,
            v_pa.starts_on + (v_w.week_number - 1) * 7 + (v_w.day_number - 1),
            v_w.sort_order, v_w.title, coalesce(v_w.description, ''),
            v_pa.id, v_pa.program_id, v_w.id)
    returning id into v_new;

    insert into athlete_workout_blocks (athlete_workout_id, position, title, kind, instructions, rpe, notes, video_url)
    select v_new, b.position, b.title, b.kind, b.instructions, b.rpe, b.notes, b.video_url
    from workout_blocks b where b.workout_id = v_w.id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- Elimina le copie sostituibili di un'assegnazione dalla data di taglio.
create or replace function public._delete_replaceable(p_assignment_id uuid, p_from date)
returns void
language sql
security definer
set search_path = public
as $$
  delete from athlete_workouts aw
  where aw.assignment_id = p_assignment_id
    and aw.scheduled_on >= p_from
    and aw.completed_at is null
    and not exists (
      select 1 from athlete_workout_blocks b
      where b.athlete_workout_id = aw.id and b.result_at is not null
    );
$$;

create or replace function public.assign_program(p_program_id uuid, p_athlete_ids uuid[], p_starts_on date, p_today date)
returns setof public.program_assignments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_ids uuid[];
  v_athlete uuid;
  v_old record;
  v_new public.program_assignments;
begin
  if v_uid is null then
    raise exception 'non autenticato' using errcode = '28000';
  end if;
  if p_starts_on is null or p_today is null then
    raise exception 'data non valida' using errcode = '22023';
  end if;
  if not public.is_program_coach(p_program_id) then
    raise exception 'programma non trovato' using errcode = 'P0002';
  end if;
  select coalesce(array_agg(distinct x), '{}') into v_ids from unnest(p_athlete_ids) x;
  if coalesce(array_length(v_ids, 1), 0) = 0
     or (select count(*) from coach_athletes
         where coach_id = v_uid and athlete_id = any (v_ids) and status <> 'invitato') <> array_length(v_ids, 1) then
    raise exception 'atleta non collegato' using errcode = '22023';
  end if;

  foreach v_athlete in array v_ids loop
    for v_old in select id, starts_on from program_assignments where athlete_id = v_athlete and active loop
      perform public._delete_replaceable(v_old.id, greatest(p_starts_on, p_today));
      update program_assignments
      set active = false, ends_on = greatest(v_old.starts_on, p_starts_on - 1)
      where id = v_old.id;
    end loop;

    insert into program_assignments (program_id, athlete_id, starts_on, active)
    values (p_program_id, v_athlete, p_starts_on, true)
    returning * into v_new;
    perform public._materialize_assignment(v_new.id);
    return next v_new;
  end loop;
  return;
end;
$$;

create or replace function public.end_assignment(p_athlete_id uuid, p_today date)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer := 0;
  v_old record;
begin
  if auth.uid() is null then
    raise exception 'non autenticato' using errcode = '28000';
  end if;
  if p_today is null then
    raise exception 'data non valida' using errcode = '22023';
  end if;
  if not exists (select 1 from coach_athletes c
                 where c.coach_id = auth.uid() and c.athlete_id = p_athlete_id and c.status <> 'invitato') then
    raise exception 'atleta non collegato' using errcode = '22023';
  end if;
  for v_old in
    select pa.id, pa.starts_on from program_assignments pa
    where pa.athlete_id = p_athlete_id and pa.active and public.is_program_coach(pa.program_id)
  loop
    perform public._delete_replaceable(v_old.id, p_today + 1);
    update program_assignments set active = false, ends_on = greatest(v_old.starts_on, p_today)
    where id = v_old.id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

create or replace function public.copy_athlete_workouts(p_ids uuid[], p_target_athlete uuid, p_target_date date)
returns setof uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_ids uuid[];
  v_min date;
  v_src record;
  v_new uuid;
begin
  if v_uid is null then
    raise exception 'non autenticato' using errcode = '28000';
  end if;
  if p_target_date is null then
    raise exception 'data non valida' using errcode = '22023';
  end if;
  select coalesce(array_agg(distinct x), '{}') into v_ids from unnest(p_ids) x;
  if coalesce(array_length(v_ids, 1), 0) = 0 then
    raise exception 'nessun allenamento da copiare' using errcode = '22023';
  end if;
  if not public.is_athlete_coach(p_target_athlete) then
    raise exception 'atleta non collegato' using errcode = '22023';
  end if;
  if (select count(*) from athlete_workouts aw
      where aw.id = any (v_ids) and public.is_athlete_coach(aw.athlete_id)) <> array_length(v_ids, 1) then
    raise exception 'allenamento non trovato' using errcode = 'P0002';
  end if;

  select min(scheduled_on) into v_min from athlete_workouts where id = any (v_ids);

  for v_src in
    select * from athlete_workouts where id = any (v_ids)
    order by scheduled_on, position, created_at, id
  loop
    insert into athlete_workouts (athlete_id, coach_id, scheduled_on, position, title, description,
                                  assignment_id, source_program_id, source_workout_id)
    values (p_target_athlete, v_uid, p_target_date + (v_src.scheduled_on - v_min), v_src.position,
            v_src.title, v_src.description, null, v_src.source_program_id, v_src.source_workout_id)
    returning id into v_new;

    insert into athlete_workout_blocks (athlete_workout_id, position, title, kind, instructions, rpe, notes, video_url)
    select v_new, b.position, b.title, b.kind, b.instructions, b.rpe, b.notes, b.video_url
    from athlete_workout_blocks b where b.athlete_workout_id = v_src.id;
    return next v_new;
  end loop;
  return;
end;
$$;

create or replace function public.add_template_workout(p_workout_id uuid, p_athlete_id uuid, p_date date)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_w workouts;
  v_new uuid;
begin
  if auth.uid() is null then
    raise exception 'non autenticato' using errcode = '28000';
  end if;
  if p_date is null then
    raise exception 'data non valida' using errcode = '22023';
  end if;
  select * into v_w from workouts where id = p_workout_id;
  if not found or not public.is_program_coach(v_w.program_id) then
    raise exception 'allenamento non trovato' using errcode = 'P0002';
  end if;
  if not public.is_athlete_coach(p_athlete_id) then
    raise exception 'atleta non collegato' using errcode = '22023';
  end if;

  insert into athlete_workouts (athlete_id, coach_id, scheduled_on, position, title, description,
                                source_program_id, source_workout_id)
  values (p_athlete_id, auth.uid(), p_date,
          coalesce((select max(position) + 1 from athlete_workouts
                    where athlete_id = p_athlete_id and scheduled_on = p_date), 0),
          v_w.title, coalesce(v_w.description, ''), v_w.program_id, v_w.id)
  returning id into v_new;

  insert into athlete_workout_blocks (athlete_workout_id, position, title, kind, instructions, rpe, notes, video_url)
  select v_new, b.position, b.title, b.kind, b.instructions, b.rpe, b.notes, b.video_url
  from workout_blocks b where b.workout_id = v_w.id;
  return v_new;
end;
$$;

create or replace function public.save_block_result(p_block_id uuid, p_result text, p_completed boolean)
returns public.athlete_workout_blocks
language plpgsql
security definer
set search_path = public
as $$
declare
  v_b public.athlete_workout_blocks;
  v_aw uuid;
begin
  if auth.uid() is null then
    raise exception 'non autenticato' using errcode = '28000';
  end if;
  select b.athlete_workout_id into v_aw
  from athlete_workout_blocks b
  join athlete_workouts aw on aw.id = b.athlete_workout_id
  where b.id = p_block_id and aw.athlete_id = auth.uid();
  if not found then
    raise exception 'blocco non trovato' using errcode = 'P0002';
  end if;

  update athlete_workout_blocks
  set result = coalesce(p_result, ''), completed = coalesce(p_completed, false), result_at = now()
  where id = p_block_id
  returning * into v_b;

  update athlete_workouts
  set started_at = coalesce(started_at, now())
  where id = v_aw;

  if not exists (select 1 from athlete_workout_blocks where athlete_workout_id = v_aw and not completed) then
    update athlete_workouts set completed_at = coalesce(completed_at, now()) where id = v_aw;
  end if;
  return v_b;
end;
$$;

create or replace function public.complete_workout(p_id uuid, p_rpe numeric, p_feedback text, p_duration int)
returns public.athlete_workouts
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.athlete_workouts;
begin
  if auth.uid() is null then
    raise exception 'non autenticato' using errcode = '28000';
  end if;
  if p_rpe is not null and (p_rpe < 0 or p_rpe > 10) then
    raise exception 'RPE non valido' using errcode = '22023';
  end if;
  if p_duration is not null and p_duration <= 0 then
    raise exception 'durata non valida' using errcode = '22023';
  end if;
  update athlete_workouts
  set completed_at = coalesce(completed_at, now()),
      started_at = coalesce(started_at, now()),
      session_rpe = p_rpe,
      athlete_feedback = coalesce(p_feedback, ''),
      duration_minutes = p_duration
  where id = p_id and athlete_id = auth.uid()
  returning * into v_row;
  if not found then
    raise exception 'allenamento non trovato' using errcode = 'P0002';
  end if;
  return v_row;
end;
$$;

create or replace function public.reopen_workout(p_id uuid)
returns public.athlete_workouts
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.athlete_workouts;
begin
  if auth.uid() is null then
    raise exception 'non autenticato' using errcode = '28000';
  end if;
  update athlete_workouts set completed_at = null
  where id = p_id and athlete_id = auth.uid()
  returning * into v_row;
  if not found then
    raise exception 'allenamento non trovato' using errcode = 'P0002';
  end if;
  return v_row;
end;
$$;

create or replace function public.coach_client_summary(p_athlete_ids uuid[], p_today date)
returns table (
  athlete_id uuid,
  c7_done int, c7_sched int,
  c30_done int, c30_sched int,
  c90_done int, c90_sched int,
  next_due date,
  last_completed_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select a.id,
    (count(w.id) filter (where w.completed_at is not null and w.scheduled_on between p_today - 6 and p_today))::int,
    (count(w.id) filter (where w.scheduled_on between p_today - 6 and p_today
                          and (w.completed_at is not null or w.scheduled_on < p_today)))::int,
    (count(w.id) filter (where w.completed_at is not null and w.scheduled_on between p_today - 29 and p_today))::int,
    (count(w.id) filter (where w.scheduled_on between p_today - 29 and p_today
                          and (w.completed_at is not null or w.scheduled_on < p_today)))::int,
    (count(w.id) filter (where w.completed_at is not null and w.scheduled_on between p_today - 89 and p_today))::int,
    (count(w.id) filter (where w.scheduled_on between p_today - 89 and p_today
                          and (w.completed_at is not null or w.scheduled_on < p_today)))::int,
    min(w.scheduled_on) filter (where w.completed_at is null and w.scheduled_on >= p_today),
    max(w.completed_at)
  from unnest(p_athlete_ids) as a(id)
  left join public.athlete_workouts w on w.athlete_id = a.id
  where auth.uid() is not null and public.is_athlete_coach(a.id)
  group by a.id;
$$;

revoke all on function public._materialize_assignment(uuid) from public, anon, authenticated;
revoke all on function public._delete_replaceable(uuid, date) from public, anon, authenticated;
revoke all on function public.assign_program(uuid, uuid[], date, date) from public, anon;
revoke all on function public.end_assignment(uuid, date) from public, anon;
revoke all on function public.copy_athlete_workouts(uuid[], uuid, date) from public, anon;
revoke all on function public.add_template_workout(uuid, uuid, date) from public, anon;
revoke all on function public.save_block_result(uuid, text, boolean) from public, anon;
revoke all on function public.complete_workout(uuid, numeric, text, int) from public, anon;
revoke all on function public.reopen_workout(uuid) from public, anon;
revoke all on function public.coach_client_summary(uuid[], date) from public, anon;
grant execute on function public.assign_program(uuid, uuid[], date, date) to authenticated;
grant execute on function public.end_assignment(uuid, date) to authenticated;
grant execute on function public.copy_athlete_workouts(uuid[], uuid, date) to authenticated;
grant execute on function public.add_template_workout(uuid, uuid, date) to authenticated;
grant execute on function public.save_block_result(uuid, text, boolean) to authenticated;
grant execute on function public.complete_workout(uuid, numeric, text, int) to authenticated;
grant execute on function public.reopen_workout(uuid) to authenticated;
grant execute on function public.coach_client_summary(uuid[], date) to authenticated;
