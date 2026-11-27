-- Messaggistica coach <-> atleta: una conversazione per coppia.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.conversations'::regclass and contype = 'u'
  ) then
    alter table public.conversations add constraint conversations_pair_key unique (coach_id, athlete_id);
  end if;
end $$;

create index if not exists messages_conversation_created_idx
  on public.messages(conversation_id, created_at desc);

create or replace function public.get_or_create_conversation(p_other uuid)
returns public.conversations
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_coach uuid;
  v_athlete uuid;
  v_conv public.conversations;
begin
  if v_me is null then
    raise exception 'non autenticato' using errcode = '28000';
  end if;
  if exists (select 1 from public.coach_athletes
             where coach_id = v_me and athlete_id = p_other and status <> 'invitato') then
    v_coach := v_me; v_athlete := p_other;
  elsif exists (select 1 from public.coach_athletes
                where coach_id = p_other and athlete_id = v_me and status <> 'invitato') then
    v_coach := p_other; v_athlete := v_me;
  else
    raise exception 'utente non collegato' using errcode = '22023';
  end if;

  insert into public.conversations (coach_id, athlete_id)
  values (v_coach, v_athlete)
  on conflict (coach_id, athlete_id) do nothing;

  select * into v_conv from public.conversations
  where coach_id = v_coach and athlete_id = v_athlete;
  return v_conv;
end $$;

create or replace function public.mark_conversation_read(p_conversation_id uuid)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_n int;
begin
  if v_me is null then
    raise exception 'non autenticato' using errcode = '28000';
  end if;
  if not exists (select 1 from public.conversations c
                 where c.id = p_conversation_id and v_me in (c.coach_id, c.athlete_id)) then
    raise exception 'conversazione non trovata' using errcode = 'P0002';
  end if;
  update public.messages
  set read_at = now()
  where conversation_id = p_conversation_id and sender_id <> v_me and read_at is null;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

create or replace function public.unread_messages_count()
returns int
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::int
  from public.messages m
  join public.conversations c on c.id = m.conversation_id
  where auth.uid() in (c.coach_id, c.athlete_id)
    and m.sender_id <> auth.uid()
    and m.read_at is null;
$$;

create or replace function public.coach_inbox()
returns table (
  athlete_id uuid,
  athlete_name text,
  conversation_id uuid,
  last_body text,
  last_at timestamptz,
  last_sender_id uuid,
  unread_count int
)
language sql
stable
security definer
set search_path = public
as $$
  select ca.athlete_id, p.full_name, c.id, lm.body, lm.created_at, lm.sender_id,
         coalesce((select count(*)::int from public.messages m
                   where m.conversation_id = c.id and m.sender_id <> auth.uid() and m.read_at is null), 0)
  from public.coach_athletes ca
  join public.profiles p on p.id = ca.athlete_id
  left join public.conversations c on c.coach_id = ca.coach_id and c.athlete_id = ca.athlete_id
  left join lateral (
    select m.body, m.created_at, m.sender_id from public.messages m
    where m.conversation_id = c.id order by m.created_at desc limit 1
  ) lm on true
  where ca.coach_id = auth.uid() and ca.status <> 'invitato'
  order by lm.created_at desc nulls last, p.full_name;
$$;

revoke all on function public.get_or_create_conversation(uuid) from public, anon;
revoke all on function public.mark_conversation_read(uuid) from public, anon;
revoke all on function public.unread_messages_count() from public, anon;
revoke all on function public.coach_inbox() from public, anon;
grant execute on function public.get_or_create_conversation(uuid) to authenticated;
grant execute on function public.mark_conversation_read(uuid) to authenticated;
grant execute on function public.unread_messages_count() to authenticated;
grant execute on function public.coach_inbox() to authenticated;
