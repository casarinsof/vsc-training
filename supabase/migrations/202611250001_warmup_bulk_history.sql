-- Riscaldamento/defaticamento, spostamento massivo, programma da allenamenti, storico esercizio.
alter table public.workouts add column warmup text not null default '', add column cooldown text not null default '';
alter table public.athlete_workouts add column warmup text not null default '', add column cooldown text not null default '';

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
    insert into athlete_workouts (athlete_id, coach_id, scheduled_on, position, title, description, warmup, cooldown,
                                  assignment_id, source_program_id, source_workout_id)
    values (v_pa.athlete_id, v_coach,
            v_pa.starts_on + (v_w.week_number - 1) * 7 + (v_w.day_number - 1),
            v_w.sort_order, v_w.title, coalesce(v_w.description, ''), v_w.warmup, v_w.cooldown,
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
    insert into athlete_workouts (athlete_id, coach_id, scheduled_on, position, title, description, warmup, cooldown,
                                  assignment_id, source_program_id, source_workout_id)
    values (p_target_athlete, v_uid, p_target_date + (v_src.scheduled_on - v_min), v_src.position,
            v_src.title, v_src.description, v_src.warmup, v_src.cooldown, null, v_src.source_program_id, v_src.source_workout_id)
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

  insert into athlete_workouts (athlete_id, coach_id, scheduled_on, position, title, description, warmup, cooldown,
                                source_program_id, source_workout_id)
  values (p_athlete_id, auth.uid(), p_date,
          coalesce((select max(position) + 1 from athlete_workouts
                    where athlete_id = p_athlete_id and scheduled_on = p_date), 0),
          v_w.title, coalesce(v_w.description, ''), v_w.warmup, v_w.cooldown, v_w.program_id, v_w.id)
  returning id into v_new;

  insert into athlete_workout_blocks (athlete_workout_id, position, title, kind, instructions, rpe, notes, video_url)
  select v_new, b.position, b.title, b.kind, b.instructions, b.rpe, b.notes, b.video_url
  from workout_blocks b where b.workout_id = v_w.id;
  return v_new;
end;
$$;

create or replace function public.move_athlete_workouts(p_ids uuid[], p_target_date date)
returns setof uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ids uuid[];
  v_athlete uuid;
  v_min date;
  v_src record;
  v_day date;
  v_next int;
  v_counters jsonb := '{}';
begin
  if auth.uid() is null then
    raise exception 'non autenticato' using errcode = '28000';
  end if;
  if p_target_date is null then
    raise exception 'data non valida' using errcode = '22023';
  end if;
  select coalesce(array_agg(distinct x), '{}') into v_ids from unnest(p_ids) x;
  if coalesce(array_length(v_ids, 1), 0) = 0 then
    raise exception 'nessun allenamento da spostare' using errcode = '22023';
  end if;
  if (select count(*) from athlete_workouts aw
      where aw.id = any (v_ids) and public.is_athlete_coach(aw.athlete_id)) <> array_length(v_ids, 1) then
    raise exception 'allenamento non trovato' using errcode = 'P0002';
  end if;
  if (select count(distinct athlete_id) from athlete_workouts where id = any (v_ids)) <> 1 then
    raise exception 'atleti diversi' using errcode = '22023';
  end if;
  select athlete_id, min(scheduled_on) into v_athlete, v_min
  from athlete_workouts where id = any (v_ids) group by athlete_id;

  for v_src in
    select * from athlete_workouts where id = any (v_ids)
    order by scheduled_on, position, created_at, id
  loop
    v_day := p_target_date + (v_src.scheduled_on - v_min);
    if v_counters ? v_day::text then
      v_next := (v_counters ->> v_day::text)::int;
    else
      select coalesce(max(position) + 1, 0) into v_next from athlete_workouts
      where athlete_id = v_athlete and scheduled_on = v_day and id <> all (v_ids);
    end if;
    update athlete_workouts set scheduled_on = v_day, position = v_next where id = v_src.id;
    v_counters := v_counters || jsonb_build_object(v_day::text, v_next + 1);
    return next v_src.id;
  end loop;
  return;
end;
$$;

create or replace function public.create_program_from_workouts(p_ids uuid[], p_name text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ids uuid[];
  v_name text := trim(coalesce(p_name, ''));
  v_monday date;
  v_prog uuid;
  v_src record;
  v_new uuid;
  v_week int;
  v_max int := 1;
begin
  if auth.uid() is null then
    raise exception 'non autenticato' using errcode = '28000';
  end if;
  if v_name = '' or length(v_name) > 200 then
    raise exception 'nome non valido' using errcode = '22023';
  end if;
  select coalesce(array_agg(distinct x), '{}') into v_ids from unnest(p_ids) x;
  if coalesce(array_length(v_ids, 1), 0) = 0 then
    raise exception 'nessun allenamento selezionato' using errcode = '22023';
  end if;
  if (select count(*) from athlete_workouts aw
      where aw.id = any (v_ids) and public.is_athlete_coach(aw.athlete_id)) <> array_length(v_ids, 1) then
    raise exception 'allenamento non trovato' using errcode = 'P0002';
  end if;

  select date_trunc('week', min(scheduled_on))::date into v_monday from athlete_workouts where id = any (v_ids);
  select coalesce(max((scheduled_on - v_monday) / 7 + 1), 1) into v_max from athlete_workouts where id = any (v_ids);

  insert into programs (coach_id, name, description, duration_weeks)
  values (auth.uid(), v_name, '', v_max) returning id into v_prog;

  insert into program_weeks (program_id, week_number, label)
  select v_prog, g, 'Settimana ' || g from generate_series(1, v_max) g;

  for v_src in
    select * from athlete_workouts where id = any (v_ids)
    order by scheduled_on, position, created_at, id
  loop
    v_week := (v_src.scheduled_on - v_monday) / 7 + 1;
    insert into workouts (program_id, title, description, warmup, cooldown, week_number, day_number, sort_order)
    values (v_prog, v_src.title, v_src.description, v_src.warmup, v_src.cooldown, v_week,
            extract(isodow from v_src.scheduled_on)::int, v_src.position)
    returning id into v_new;
    insert into workout_blocks (workout_id, position, title, kind, instructions, rpe, notes, video_url)
    select v_new, b.position, b.title, b.kind, b.instructions, b.rpe, b.notes, b.video_url
    from athlete_workout_blocks b where b.athlete_workout_id = v_src.id;
  end loop;
  return v_prog;
end;
$$;

create or replace function public.exercise_history(p_athlete_id uuid, p_title text, p_before date)
returns table (
  workout_id uuid, scheduled_on date, workout_title text, block_title text,
  instructions text, result text, completed boolean, result_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select aw.id, aw.scheduled_on, aw.title, b.title, b.instructions, b.result, b.completed, b.result_at
  from athlete_workout_blocks b
  join athlete_workouts aw on aw.id = b.athlete_workout_id
  where auth.uid() is not null
    and public.is_athlete_coach(p_athlete_id)
    and aw.athlete_id = p_athlete_id
    and aw.scheduled_on < p_before
    and lower(trim(regexp_replace(regexp_replace(b.title, '^\s*[A-Za-z]\d?\)\s*', ''), '\s+', ' ', 'g')))
      = lower(trim(regexp_replace(regexp_replace(p_title, '^\s*[A-Za-z]\d?\)\s*', ''), '\s+', ' ', 'g')))
  order by aw.scheduled_on desc, aw.position desc, b.position
  limit 10;
$$;

revoke all on function public._materialize_assignment(uuid) from public, anon, authenticated;
revoke all on function public.move_athlete_workouts(uuid[], date) from public, anon;
revoke all on function public.create_program_from_workouts(uuid[], text) from public, anon;
revoke all on function public.exercise_history(uuid, text, date) from public, anon;
grant execute on function public.move_athlete_workouts(uuid[], date) to authenticated;
grant execute on function public.create_program_from_workouts(uuid[], text) to authenticated;
grant execute on function public.exercise_history(uuid, text, date) to authenticated;
