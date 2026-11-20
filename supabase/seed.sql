-- Dati di prova per lo sviluppo locale (supabase db reset).
-- Password per tutti gli utenti: password123

do $$
declare
  coach_id   uuid := '00000000-0000-0000-0000-0000000000c1';
  elena_id   uuid := '00000000-0000-0000-0000-0000000000a1';
  marco_id   uuid := '00000000-0000-0000-0000-0000000000a2';
  program_id uuid := '00000000-0000-0000-0000-0000000000b1';
  w1 uuid := gen_random_uuid();
  w2 uuid := gen_random_uuid();
  w3 uuid := gen_random_uuid();
  u record;
begin
  for u in
    select * from (values
      (coach_id, 'coach@vsc.local', 'Francesco Coach'),
      (elena_id, 'elena@vsc.local', 'Elena Rossi'),
      (marco_id, 'marco@vsc.local', 'Marco Bianchi')
    ) as t(id, email, full_name)
  loop
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change
    ) values (
      '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
      crypt('password123', gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', u.full_name),
      now(), now(), '', '', '', ''
    );

    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (
      gen_random_uuid(), u.id, u.id::text,
      jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
      'email', now(), now(), now()
    );
  end loop;

  insert into public.profiles (id, role, full_name) values
    (coach_id, 'coach', 'Francesco Coach'),
    (elena_id, 'atleta', 'Elena Rossi'),
    (marco_id, 'atleta', 'Marco Bianchi');

  insert into public.coach_athletes (coach_id, athlete_id, status, goal, started_at) values
    (coach_id, elena_id, 'attivo', 'Forza', current_date - 30),
    (coach_id, marco_id, 'attivo', 'Ricomposizione corporea', current_date - 10);

  insert into public.programs (id, coach_id, name, description, duration_weeks)
  values (program_id, coach_id, 'Forza base', 'Programma di prova per lo sviluppo locale', 2);

  insert into public.program_weeks (program_id, week_number, label) values
    (program_id, 1, 'Settimana di adattamento'),
    (program_id, 2, 'Carico');

  insert into public.workouts (id, program_id, title, week_number, day_number, sort_order) values
    (w1, program_id, 'Lower Body', 1, 1, 0),
    (w2, program_id, 'Upper Body', 1, 3, 0),
    (w3, program_id, 'Full Body', 1, 5, 0);

  insert into public.workout_blocks (workout_id, position, title, kind, instructions, rpe, video_url) values
    (w1, 0, 'Back Squat', 'single', E'5x5 @ 70%\nRecupero 2''', 7, 'https://www.youtube.com/watch?v=ultWZbUMPL8'),
    (w1, 1, 'Affondi + Plank', 'superset', E'3x10 per gamba\n3x40"', 8, null),
    (w2, 0, 'Panca piana', 'single', E'4x6\nRecupero 2''30"', 8, null),
    (w2, 1, 'Circuito spalle', 'circuit', E'3 giri:\n12 alzate laterali\n10 face pull\n15 push-up', null, null),
    (w3, 0, 'Stacco da terra', 'single', E'5x3 @ 75%', 8, null);

  insert into public.program_assignments (program_id, athlete_id, starts_on, active) values
    (program_id, elena_id, date_trunc('week', current_date)::date, true);
end $$;
