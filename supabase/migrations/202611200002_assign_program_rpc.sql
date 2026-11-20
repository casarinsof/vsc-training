-- Cleanup: keep only the most recent active assignment per athlete.
with ranked as (
  select id, row_number() over (partition by athlete_id order by created_at desc, id desc) as rn
  from public.program_assignments
  where active
)
update public.program_assignments pa
set active = false, ends_on = coalesce(pa.ends_on, current_date)
from ranked r
where pa.id = r.id and r.rn > 1;

create unique index program_assignments_one_active_idx
  on public.program_assignments (athlete_id) where active;

create or replace function public.assign_program(p_program_id uuid, p_athlete_ids uuid[], p_starts_on date)
returns setof public.program_assignments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_ids uuid[];
begin
  if v_uid is null then
    raise exception 'non autenticato' using errcode = '28000';
  end if;
  if p_starts_on is null then
    raise exception 'data non valida' using errcode = '22023';
  end if;
  if not exists (select 1 from programs where id = p_program_id and coach_id = v_uid) then
    raise exception 'programma non trovato' using errcode = 'P0002';
  end if;
  select coalesce(array_agg(distinct x), '{}') into v_ids from unnest(p_athlete_ids) x;
  if coalesce(array_length(v_ids, 1), 0) = 0
     or (select count(*) from coach_athletes
         where coach_id = v_uid and athlete_id = any (v_ids) and status <> 'invitato') <> array_length(v_ids, 1) then
    raise exception 'atleta non collegato' using errcode = '22023';
  end if;

  update program_assignments
  set active = false, ends_on = greatest(starts_on, p_starts_on - 1)
  where athlete_id = any (v_ids) and active;

  return query
  insert into program_assignments (program_id, athlete_id, starts_on, active)
  select p_program_id, a, p_starts_on, true from unnest(v_ids) a
  returning *;
end;
$$;

-- Edit start date of an athlete's active assignment (coach must own program and be linked).
create or replace function public.update_assignment_start(p_athlete_id uuid, p_starts_on date)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare v_count integer;
begin
  if auth.uid() is null then raise exception 'non autenticato' using errcode = '28000'; end if;
  update program_assignments pa set starts_on = p_starts_on
  where pa.athlete_id = p_athlete_id and pa.active
    and exists (select 1 from programs p where p.id = pa.program_id and p.coach_id = auth.uid())
    and exists (select 1 from coach_athletes c where c.coach_id = auth.uid() and c.athlete_id = p_athlete_id and c.status <> 'invitato');
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.end_assignment(p_athlete_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare v_count integer;
begin
  if auth.uid() is null then raise exception 'non autenticato' using errcode = '28000'; end if;
  update program_assignments pa
  set active = false, ends_on = greatest(pa.starts_on, current_date)
  where pa.athlete_id = p_athlete_id and pa.active
    and exists (select 1 from programs p where p.id = pa.program_id and p.coach_id = auth.uid())
    and exists (select 1 from coach_athletes c where c.coach_id = auth.uid() and c.athlete_id = p_athlete_id and c.status <> 'invitato');
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.athlete_last_activity(p_athlete_ids uuid[])
returns table (athlete_id uuid, last_block_at timestamptz, last_log_at timestamptz)
language sql
stable
security invoker
set search_path = public
as $$
  select a.id,
    (select max(b.created_at) from block_results b where b.athlete_id = a.id),
    (select max(l.completed_at) from workout_logs l where l.athlete_id = a.id and l.completed_at is not null)
  from unnest(p_athlete_ids) as a(id);
$$;

revoke all on function public.assign_program(uuid, uuid[], date) from public, anon;
revoke all on function public.update_assignment_start(uuid, date) from public, anon;
revoke all on function public.end_assignment(uuid) from public, anon;
revoke all on function public.athlete_last_activity(uuid[]) from public, anon;
grant execute on function public.assign_program(uuid, uuid[], date) to authenticated;
grant execute on function public.update_assignment_start(uuid, date) to authenticated;
grant execute on function public.end_assignment(uuid) to authenticated;
grant execute on function public.athlete_last_activity(uuid[]) to authenticated;
