-- Commenti con foto/video: limiti bucket, durata video e RLS allegati più stretta.
update storage.buckets
set file_size_limit = 52428800,
    allowed_mime_types = array['image/jpeg','image/png','image/webp','image/heic','image/heif','video/mp4','video/quicktime']
where id = 'athlete-media';

alter table public.media_attachments
  add column if not exists duration_seconds int;
alter table public.media_attachments
  drop constraint if exists media_attachments_duration_chk;
alter table public.media_attachments
  add constraint media_attachments_duration_chk
  check (duration_seconds is null or (duration_seconds >= 0 and duration_seconds <= 65));

create or replace function public.can_access_comment(p_comment_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.workout_comments c
    where c.id = p_comment_id
      and (
        (c.workout_id is not null and public.is_workout_participant(c.workout_id))
        or (c.athlete_workout_id is not null
            and (public.is_athlete_workout_owner(c.athlete_workout_id)
                 or public.is_athlete_workout_coach(c.athlete_workout_id)))
      )
  );
$$;
revoke all on function public.can_access_comment(uuid) from public;
grant execute on function public.can_access_comment(uuid) to anon, authenticated;

drop policy if exists "allegati visibili ai partecipanti del commento" on public.media_attachments;
create policy "allegati visibili ai partecipanti del commento"
  on public.media_attachments for select
  using (public.can_access_comment(comment_id));

drop policy if exists "allegati caricati dal proprietario" on public.media_attachments;
create policy "allegati caricati dal proprietario"
  on public.media_attachments for insert
  with check (auth.uid() = owner_id and public.can_access_comment(comment_id));
