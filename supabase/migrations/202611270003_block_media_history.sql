-- Foto/video per singolo blocco e nessun completamento automatico dell'allenamento.

alter table public.workout_comments
  add column if not exists athlete_workout_block_id uuid references public.athlete_workout_blocks(id) on delete cascade;

create index if not exists workout_comments_block_created_idx
  on public.workout_comments (athlete_workout_block_id, created_at);

create or replace function public.check_comment_block()
returns trigger
language plpgsql
as $$
begin
  if new.athlete_workout_block_id is not null
     and not exists (
       select 1 from public.athlete_workout_blocks b
       where b.id = new.athlete_workout_block_id
         and b.athlete_workout_id = new.athlete_workout_id
     ) then
    raise exception 'il blocco non appartiene all''allenamento' using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists workout_comments_check_block on public.workout_comments;
create trigger workout_comments_check_block
  before insert or update on public.workout_comments
  for each row execute function public.check_comment_block();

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

  return v_b;
end;
$$;

revoke all on function public.save_block_result(uuid, text, boolean) from public, anon;
grant execute on function public.save_block_result(uuid, text, boolean) to authenticated;
