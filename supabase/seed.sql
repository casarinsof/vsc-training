-- Dati di prova per lo sviluppo locale (supabase db reset).
-- Password per tutti gli utenti: password123

do $$
declare
  coach_id   uuid := '00000000-0000-0000-0000-0000000000c1';
  elena_id   uuid := '00000000-0000-0000-0000-0000000000a1';
  marco_id   uuid := '00000000-0000-0000-0000-0000000000a2';
  program_id uuid := '00000000-0000-0000-0000-0000000000b1';
  program2_id uuid := '00000000-0000-0000-0000-0000000000b2';
  v_start date := date_trunc('week', current_date)::date - 14;
  v_assign uuid;
  v_w uuid;
  v_wk int;
  v_day int;
  v_i int;
  v_extra uuid;
  r record;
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

  insert into public.programs (id, coach_id, name, description, duration_weeks) values
    (program_id, coach_id, 'Forza base', 'Forza e condizionamento, 3 sedute a settimana (Lun/Mer/Ven)', 5),
    (program2_id, coach_id, 'Richiamo 2 settimane', 'Programma breve per provare l''assegnazione', 2);

  insert into public.program_weeks (program_id, week_number, label) values
    (program_id, 1, 'Adattamento'),
    (program_id, 2, 'Accumulo'),
    (program_id, 3, 'Carico'),
    (program_id, 4, 'Intensificazione'),
    (program_id, 5, 'Scarico'),
    (program2_id, 1, 'Richiamo'),
    (program2_id, 2, 'Richiamo +');

  -- Forza base: 5 settimane x 3 giorni (1 = Lun, 3 = Mer, 5 = Ven).
  for v_wk in 1..5 loop
    for v_day in select unnest(array[1,3,5]) loop
      v_w := gen_random_uuid();
      insert into public.workouts (id, program_id, title, week_number, day_number, sort_order, warmup, cooldown)
      values (v_w, program_id,
        case v_day when 1 then 'Lower Body' when 3 then 'Upper Body' else 'Full Body + Conditioning' end,
        v_wk, v_day, 0,
        case v_day when 1 then E'5'' bici + mobilità anca/caviglia\n2 serie leggere di squat' when 3 then E'Mobilità spalle con elastico\n2x10 face pull leggeri' else E'5'' corda + dinamici' end,
        case v_day when 1 then E'Stretching quadricipiti e glutei 5''' when 3 then E'Stretching pettorali e dorsali 5''' else '' end);

      if v_day = 1 then
        insert into public.workout_blocks (workout_id, position, title, kind, instructions, rpe, video_url) values
          (v_w, 0, 'Back Squat', 'single', format(E'5x5 @ %s%%\nRecupero 2''', 65 + v_wk * 3), 7, 'https://www.youtube.com/watch?v=ultWZbUMPL8'),
          (v_w, 1, 'Stacco rumeno', 'single', format(E'4x8 @ %s%%\nRecupero 2''', 55 + v_wk * 2), 7, null),
          (v_w, 2, 'Affondi + Plank', 'superset', E'3x10 per gamba\n3x40"', 8, null),
          (v_w, 3, 'Calf raise', 'single', E'3x15\nRecupero 60"', null, null);
      elsif v_day = 3 then
        insert into public.workout_blocks (workout_id, position, title, kind, instructions, rpe) values
          (v_w, 0, 'Panca piana', 'single', format(E'4x6 @ %s%%\nRecupero 2''30"', 65 + v_wk * 3), 8),
          (v_w, 1, 'Trazioni assistite', 'single', E'4x6-8\nRecupero 2''', 8),
          (v_w, 2, 'Circuito spalle', 'circuit', E'3 giri:\n12 alzate laterali\n10 face pull\n15 push-up', null);
      else
        insert into public.workout_blocks (workout_id, position, title, kind, instructions, rpe) values
          (v_w, 0, 'Stacco da terra', 'single', format(E'5x3 @ %s%%', 70 + v_wk * 2), 8),
          (v_w, 1, 'Push press', 'single', E'4x5\nRecupero 2''', 7),
          (v_w, 2, 'Kettlebell swing + Burpees', 'superset', E'4 giri:\n15 swing\n8 burpees\nRecupero 90" tra i giri', 8),
          (v_w, 3, 'Defaticamento', 'single', E'8'' bici facile + mobilità anche', null);
      end if;
    end loop;
  end loop;

  -- Programma breve: 2 settimane x 2 giorni.
  for v_wk in 1..2 loop
    for v_day in select unnest(array[2,4]) loop
      v_w := gen_random_uuid();
      insert into public.workouts (id, program_id, title, week_number, day_number, sort_order)
      values (v_w, program2_id, case v_day when 2 then 'Richiamo gambe' else 'Richiamo spinta/tirata' end, v_wk, v_day, 0);
      insert into public.workout_blocks (workout_id, position, title, kind, instructions, rpe) values
        (v_w, 0, 'Goblet squat', 'single', E'3x12\nRecupero 90"', 6),
        (v_w, 1, 'Rematore manubrio', 'single', E'3x10 per lato', 7);
    end loop;
  end loop;

  -- Elena: assegnazione di Forza base, iniziata 2 settimane fa (lunedì).
  insert into public.program_assignments (program_id, athlete_id, starts_on, active)
  values (program_id, elena_id, v_start, true) returning id into v_assign;
  perform public._materialize_assignment(v_assign);

  -- Settimana 1: tutto completato.
  -- Settimana 2: Lun completato, Mer saltato (nulla), Ven parziale (primo blocco fatto, non completato).
  -- Settimana corrente: Lun completato; il resto resta com'è (passati = saltati, oggi/futuri = in programma).
  for r in
    select aw.id, aw.scheduled_on, (aw.scheduled_on - v_start) as off
    from public.athlete_workouts aw
    where aw.athlete_id = elena_id and aw.assignment_id = v_assign
    order by aw.scheduled_on
  loop
    if r.off < 7 or r.off = 7 or r.off = 14 then
      if r.scheduled_on < current_date then
        update public.athlete_workout_blocks
        set result = case position
              when 0 then E'Tutte le serie completate.\n+2,5 kg sull''ultima serie.'
              when 1 then 'Ok, buon controllo.'
              else 'Fatto.' end,
            completed = true,
            result_at = r.scheduled_on + time '18:30'
        where athlete_workout_id = r.id;
        update public.athlete_workouts
        set started_at = r.scheduled_on + time '18:00',
            completed_at = r.scheduled_on + time '19:05',
            session_rpe = 6.5 + (r.off % 3),
            athlete_feedback = case r.off % 3
              when 0 then 'Gambe pesanti ma sensazioni buone.'
              when 1 then 'Seduta fluida, ho chiuso con energia.'
              else 'Un po'' stanca, recuperi allungati.' end,
            duration_minutes = 55 + (r.off % 3) * 5
        where id = r.id;
      end if;
    elsif r.off = 11 then
      update public.athlete_workout_blocks
      set result = 'Fatto 4x8 @ 60 kg.', completed = true, result_at = r.scheduled_on + time '18:20'
      where athlete_workout_id = r.id and position = 0;
      update public.athlete_workouts set started_at = r.scheduled_on + time '18:00' where id = r.id;
    end if;
  end loop;

  -- Allenamento extra del coach (senza assegnazione) nello stesso giorno di domani... e oggi.
  insert into public.athlete_workouts (athlete_id, coach_id, scheduled_on, position, title, description)
  values (elena_id, coach_id, current_date + 1, 1, 'Mobilità e core', 'Sessione extra di recupero attivo')
  returning id into v_extra;
  insert into public.athlete_workout_blocks (athlete_workout_id, position, title, kind, instructions) values
    (v_extra, 0, 'Mobilità anche e spalle', 'circuit', E'2 giri:\n10 cat-cow\n8 world greatest stretch\n10 band pull apart'),
    (v_extra, 1, 'Core', 'superset', E'3 giri:\n30" dead bug\n30" side plank per lato');

  -- Secondo allenamento nello stesso giorno (oggi), position 1.
  insert into public.athlete_workouts (athlete_id, coach_id, scheduled_on, position, title, description)
  values (elena_id, coach_id, current_date, 1, 'Corsa facile', 'Da fare in aggiunta alla seduta di forza')
  returning id into v_extra;
  insert into public.athlete_workout_blocks (athlete_workout_id, position, title, kind, instructions, rpe) values
    (v_extra, 0, 'Corsa continua', 'single', E'30'' a ritmo conversazionale\nFC zona 2', 4);
end $$;

-- Conversazioni di esempio coach <-> atleti.
do $$
declare
  coach_id uuid := '00000000-0000-0000-0000-0000000000c1';
  elena_id uuid := '00000000-0000-0000-0000-0000000000a1';
  marco_id uuid := '00000000-0000-0000-0000-0000000000a2';
  c_elena uuid;
  c_marco uuid;
begin
  insert into public.conversations (coach_id, athlete_id) values (coach_id, elena_id) returning id into c_elena;
  insert into public.conversations (coach_id, athlete_id) values (coach_id, marco_id) returning id into c_marco;

  insert into public.messages (conversation_id, sender_id, body, read_at, created_at) values
    (c_elena, coach_id, 'Ciao Elena, come è andata la seduta di lunedì?', now() - interval '3 days', now() - interval '3 days'),
    (c_elena, elena_id, 'Ciao coach! Bene, lo squat era pesante ma ho chiuso tutte le serie.', now() - interval '3 days' + interval '1 hour', now() - interval '3 days' + interval '40 minutes'),
    (c_elena, coach_id, 'Ottimo. Mercoledì proviamo ad aumentare di 2,5 kg se le sensazioni restano buone.', now() - interval '2 days', now() - interval '2 days'),
    (c_elena, elena_id, 'Perfetto, grazie!', now() - interval '2 days' + interval '1 hour', now() - interval '2 days' + interval '30 minutes'),
    (c_elena, coach_id, 'Ricordati di dormire bene prima della seduta di domani.', now() - interval '1 day', now() - interval '1 day'),
    (c_elena, elena_id, 'Domani ho un po'' di mal di schiena, posso ridurre il carico dello stacco?', null, now() - interval '3 hours');

  insert into public.messages (conversation_id, sender_id, body, read_at, created_at)
  values (c_marco, coach_id, 'Ciao Marco, benvenuto! Per qualsiasi dubbio scrivimi qui.', null, now() - interval '1 day');
end $$;

-- Commenti di esempio su un allenamento passato completato di Elena.
do $$
declare
  coach_id uuid := '00000000-0000-0000-0000-0000000000c1';
  elena_id uuid := '00000000-0000-0000-0000-0000000000a1';
  v_aw uuid;
begin
  select aw.id into v_aw from public.athlete_workouts aw
  join public.profiles p on p.id = aw.athlete_id and p.full_name = 'Elena Rossi'
  where aw.completed_at is not null and aw.scheduled_on < current_date
  order by aw.scheduled_on limit 1;
  insert into public.workout_comments (athlete_workout_id, author_id, body, created_at) values
    (v_aw, elena_id, 'Coach, sull''ultima serie lo squat mi è sembrato un po'' instabile. Puoi guardare il video?', now() - interval '5 days'),
    (v_aw, coach_id, 'Ho visto, ottima profondità. Tieni il busto più rigido in uscita e restiamo su questo carico.', now() - interval '5 days' + interval '2 hours');
end $$;
