-- ============================================================================
-- KMS Campusly · Dummy data for hands-on testing
-- ============================================================================
-- Run in the Supabase SQL editor (or psql) AFTER migrations 0000–0003 and
-- `npm run db:seed` (academy + current academic year + owner must exist).
--
-- • Everything is relative to TODAY and the CURRENT academic year, so it can
--   be run any time (needs ≥ 45 days into the year so there is history).
-- • One transaction: if anything fails, nothing is written.
-- • Every root row it creates is recorded in public._dummy_seed so
--   dummy-data-cleanup.sql can remove exactly this data and nothing else.
-- • Real data is not modified, except: your owner account (+923052449933, or the
--   first Owner) becomes parent of 2 demo students and teacher of Grade 8 Maths,
--   so every one of your roles has something to look at.
-- • No push notifications are sent (all demo notifications are push-cancelled).
-- • Attendance is intentionally not seeded (module deferred).
--
-- ── Test logins ── password for all: Campusly#2026 ─────────────────────────
--   Admin                      Bilal Ahmed      0399 0000001
--   Admin (deactivated)        Nida Farooq      0399 0000002   → login refused
--   Teacher · Physics, 9-A CT  Ayesha Khan      0399 0000011
--   Teacher + Admin · Maths    Usman Tariq      0399 0000012   → role switcher
--   Teacher · English, 10-A CT Fatima Noor      0399 0000013
--   Teacher · Chemistry, FSc   Imran Siddiqui   0399 0000014
--   Teacher · Bio/Urdu, 8-A CT Sadia Malik      0399 0000015
--   Teacher (invited, no pwd)  Kamran Akhtar    0399 0000016   → needs setup link
--   Teacher (deactivated)      Zubair Hassan    0399 0000017
--   Parent · 2 children        Raza Ahmed       0399 0010001   (Ali 9-A, Sara 10-A)
--   Parent · same 2 children   Samina Raza      0399 0010002
--   Parent · 2 children        Tariq Malik      0399 0010003   (Grade 8 + FSc)
--   Other parents              0399 001xxxx — the final query lists all of them.
--
-- What you get: 6 classes (1 archived), 24 class-subjects, 55 students (moves,
-- removals, new admissions, a subject exemption, personal fees), full syllabi,
-- lesson logs, weekly plans + comments, homework, mid-term/monthly/weekly tests
-- (published, draft, unlocked, correction requested), fee rows for every month
-- of the year (paid/unpaid/waived, defaulters), salaries with a raise and a
-- future change, holidays, announcements, notifications and an activity trail.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public._dummy_seed (
  tbl text NOT NULL,
  id  uuid NOT NULL,
  PRIMARY KEY (tbl, id)
);
ALTER TABLE public._dummy_seed ENABLE ROW LEVEL SECURITY;  -- keep it off Supabase's public REST API

DO $seed$
DECLARE
  c_pw constant text := '$argon2id$v=19$m=19456,t=2,p=1$q8xz5tfDio4NhftAn+MhQQ$bJtqAxv1rzajBBW+TYb4/T34cUmtQmNiYmhY550eh8I'; -- Campusly#2026
  c_tz constant text := 'Asia/Karachi';

  v_now      timestamptz := now();
  v_today    date := (now() AT TIME ZONE 'Asia/Karachi')::date;
  v_month    date;  -- 1st of this month
  v_prev     date;  -- 1st of last month
  v_next     date;  -- 1st of next month
  v_ws       date;  -- Monday of this week
  v_academy  uuid;
  v_settings jsonb;
  v_prefix   text;
  v_fee_join boolean;
  v_dl_wd    int;
  v_dl_time  time;
  v_owner    uuid;
  v_owner_nm text;
  v_owner_sur text;
  v_year     uuid;
  v_ys       date;
  v_ye       date;
  v_ysm      date;  -- 1st of the year's first month
  v_wd       smallint[];
  v_sy       int;

  -- key dates
  v_arch   date;  -- Grade 9 – C merged into 9 – B (archived)
  v_switch date;  -- Chemistry 9 – B: Zubair → Imran
  v_mv     date;  -- one student moves 9 – B → 9 – A
  v_rm     date;  -- one student transferred out
  v_d_mid  date;  -- mid-term exam
  v_d_mon  date;  -- monthly test
  v_d_w1   date;  -- weekly test 1
  v_d_w2   date;  -- weekly test 2
  v_d_w3   date;  -- weekly test 3 (draft)
  v_d_fut  date;  -- upcoming quiz

  -- staff
  u_bilal uuid; u_nida uuid; u_ayesha uuid; u_usman uuid; u_fatima uuid;
  u_imran uuid; u_sadia uuid; u_kamran uuid; u_zubair uuid; u_raza uuid;

  -- named students
  s_own1 uuid; s_own2 uuid; s_ali uuid; s_sara uuid; s_mal1 uuid; s_mal2 uuid;
  s_mv uuid; s_rem1 uuid; s_rem2 uuid; s_excl uuid;

  r record; r2 record;
  v_id uuid; v_id2 uuid; v_grp uuid; v_book uuid; v_ch uuid;
  v_i int; v_n int; v_g int := 0; v_p int := 10;
  v_nm text; v_first text; v_sur text; v_reg text; v_gender gender; v_adm date; v_yr int;
  v_target date; v_nch int; v_span int;
  v_w date[]; v_wn int; v_last date; v_done int; v_total int; v_exp numeric; v_d date;
  v_ts timestamptz; v_late boolean; v_status plan_status;
  v_m date;

  boys     text[] := ARRAY['Ali','Hamza','Usman','Bilal','Ahmed','Hassan','Zain','Saad','Omar','Danish','Fahad','Areeb','Rayyan','Taha','Shayan','Abdullah','Haris','Moiz'];
  girls    text[] := ARRAY['Ayesha','Fatima','Zainab','Hira','Maryam','Sana','Iqra','Areeba','Mahnoor','Laiba','Eman','Hafsa','Noor','Alishba','Rida','Anaya','Kinza','Minahil'];
  surnames text[] := ARRAY['Khan','Ahmed','Raza','Butt','Hussain','Iqbal','Sheikh','Qureshi','Chaudhry','Siddiqui','Mirza','Abbasi','Farooq','Javed','Rehman'];
  fathers  text[] := ARRAY['Tariq','Imran','Kashif','Nadeem','Shahid','Asif','Khalid','Javed','Sohail','Rashid','Naveed','Faisal','Waqar','Amir','Zahid'];
  mothers  text[] := ARRAY['Rubina','Saima','Nazia','Farah','Shazia','Asma','Uzma','Sadia','Bushra','Nighat','Samina','Fozia'];
  places   text[] := ARRAY['Model Town','Johar Town','Gulberg III','Faisal Town','Township','Garden Town','Wapda Town','Iqbal Town','Samanabad','Cantt'];
BEGIN
  -- ── 0. Guards & context ────────────────────────────────────────────────────
  IF EXISTS (SELECT 1 FROM public._dummy_seed) OR EXISTS (SELECT 1 FROM users WHERE phone LIKE '+92399%') THEN
    RAISE EXCEPTION 'Dummy data is already loaded. Run dummy-data-cleanup.sql first, then run this again.';
  END IF;

  SELECT id, settings INTO v_academy, v_settings FROM academy ORDER BY created_at LIMIT 1;
  IF v_academy IS NULL THEN RAISE EXCEPTION 'No academy found. Run "npm run db:seed" first.'; END IF;

  SELECT u.id, u.name INTO v_owner, v_owner_nm FROM users u WHERE u.academy_id = v_academy AND u.phone = '+923052449933';
  IF v_owner IS NULL THEN
    SELECT u.id, u.name INTO v_owner, v_owner_nm
    FROM users u JOIN role_assignments ra ON ra.user_id = u.id AND ra.role = 'super_admin' AND ra.active
    WHERE u.academy_id = v_academy ORDER BY u.created_at LIMIT 1;
  END IF;
  IF v_owner IS NULL THEN RAISE EXCEPTION 'No Owner (super_admin) account found.'; END IF;
  v_owner_sur := regexp_replace(trim(v_owner_nm), '^.*\s', '');

  SELECT id, start_date, end_date, working_days INTO v_year, v_ys, v_ye, v_wd
  FROM academic_years WHERE academy_id = v_academy AND is_current;
  IF v_year IS NULL THEN RAISE EXCEPTION 'No current academic year. Create one in Settings first.'; END IF;
  IF v_today < v_ys + 45 OR v_today > v_ye THEN
    RAISE EXCEPTION 'Today (%) must be at least 45 days into the current academic year (% → %).', v_today, v_ys, v_ye;
  END IF;

  v_prefix   := coalesce(v_settings->>'registrationPrefix', 'CL');
  v_fee_join := coalesce((v_settings->>'feeRowOnJoin')::boolean, true);
  v_dl_wd    := coalesce((v_settings->'weeklyPlanDeadline'->>'weekday')::int, 1);
  v_dl_time  := coalesce((v_settings->'weeklyPlanDeadline'->>'time')::time, time '10:00');
  v_sy    := extract(year FROM v_ys)::int;
  v_ysm   := date_trunc('month', v_ys)::date;
  v_month := date_trunc('month', v_today)::date;
  v_prev  := (v_month - interval '1 month')::date;
  v_next  := (v_month + interval '1 month')::date;
  v_ws    := v_today - (extract(isodow FROM v_today)::int - 1);

  PERFORM setseed(0.4242);  -- same "random" data on every run

  -- ── 1. Holidays (only ones not already defined) ───────────────────────────
  WITH ins AS (
    INSERT INTO holidays (academy_id, academic_year_id, name, start_date, end_date)
    SELECT v_academy, v_year, h.nm, h.s, h.e
    FROM (VALUES
      ('Summer vacation',          make_date(v_sy, 6, 1),   make_date(v_sy, 7, 31)),
      ('Independence Day',         make_date(v_sy, 8, 14),  make_date(v_sy, 8, 14)),
      ('Iqbal Day',                make_date(v_sy, 11, 9),  make_date(v_sy, 11, 9)),
      ('Quaid Day & winter break', make_date(v_sy, 12, 25), make_date(v_sy + 1, 1, 1)),
      ('Kashmir Day',              make_date(v_sy + 1, 2, 5), make_date(v_sy + 1, 2, 5)),
      ('Pakistan Day',             make_date(v_sy + 1, 3, 23), make_date(v_sy + 1, 3, 23))
    ) h(nm, s, e)
    WHERE h.s >= v_ys AND h.e <= v_ye
      AND NOT EXISTS (SELECT 1 FROM holidays x WHERE x.academic_year_id = v_year AND lower(x.name) = lower(h.nm))
    RETURNING id
  )
  INSERT INTO public._dummy_seed SELECT 'holidays', id FROM ins;

  -- Working-day calendar for the whole year (same rule as the app: working weekday and not a holiday)
  CREATE TEMP TABLE _cal (d date PRIMARY KEY, working boolean NOT NULL) ON COMMIT DROP;
  INSERT INTO _cal
  SELECT g::date,
         extract(isodow FROM g)::smallint = ANY (v_wd)
         AND NOT EXISTS (SELECT 1 FROM holidays h WHERE h.academic_year_id = v_year AND g::date BETWEEN h.start_date AND h.end_date)
  FROM generate_series(v_ys::timestamp, v_ye::timestamp, interval '1 day') g;

  v_arch   := (SELECT min(d) FROM _cal WHERE working AND d >= v_ys + 40);
  v_switch := (SELECT min(d) FROM _cal WHERE working AND d >= v_ys + 50);
  v_mv     := (SELECT min(d) FROM _cal WHERE working AND d >= greatest(v_prev + 9, v_ys + 60) AND d < v_today - 3);
  IF v_mv IS NULL THEN v_mv := (SELECT max(d) FROM _cal WHERE working AND d < v_today - 7); END IF;
  v_rm     := (SELECT min(d) FROM _cal WHERE working AND d >= least(v_ys + 100, v_prev - 20));
  v_d_mid  := (SELECT max(d) FROM _cal WHERE working AND d <= greatest(v_today - 45, v_ys + 20));
  v_d_mon  := (SELECT max(d) FROM _cal WHERE working AND d <= v_today - 16);
  v_d_w1   := (SELECT max(d) FROM _cal WHERE working AND d <= v_today - 30);
  v_d_w2   := (SELECT max(d) FROM _cal WHERE working AND d <= v_today - 9);
  v_d_w3   := (SELECT max(d) FROM _cal WHERE working AND d <= v_today - 2);
  v_d_fut  := coalesce((SELECT min(d) FROM _cal WHERE working AND d >= v_today + 3), v_ye);

  -- ── 2. Staff accounts ──────────────────────────────────────────────────────
  CREATE TEMP TABLE _u (k text PRIMARY KEY, id uuid NOT NULL) ON COMMIT DROP;
  INSERT INTO _u VALUES ('owner', v_owner);

  FOR r IN SELECT * FROM (VALUES
    ('bilal',  'Bilal Ahmed',    '+923990000001', '{admin}'::text[],         true,  'active',      0.02::float8, 0),
    ('nida',   'Nida Farooq',    '+923990000002', '{admin}'::text[],         true,  'deactivated', 75::float8,   0),
    ('ayesha', 'Ayesha Khan',    '+923990000011', '{teacher}'::text[],       true,  'active',      0.01::float8, 0),
    ('usman',  'Usman Tariq',    '+923990000012', '{teacher,admin}'::text[], true,  'active',      0.1::float8,  0),
    ('fatima', 'Fatima Noor',    '+923990000013', '{teacher}'::text[],       true,  'active',      1::float8,    0),
    ('imran',  'Imran Siddiqui', '+923990000014', '{teacher}'::text[],       true,  'active',      0.3::float8,  50),
    ('sadia',  'Sadia Malik',    '+923990000015', '{teacher}'::text[],       true,  'active',      6::float8,    0),
    ('kamran', 'Kamran Akhtar',  '+923990000016', '{teacher}'::text[],       false, 'active',      NULL::float8, 999),
    ('zubair', 'Zubair Hassan',  '+923990000017', '{teacher}'::text[],       true,  'deactivated', 150::float8,  0)
  ) t(k, nm, ph, roles, haspw, st, seen_days, joined_after)
  LOOP
    v_ts := CASE WHEN r.joined_after = 999 THEN ((v_prev + 3) + time '11:00') AT TIME ZONE c_tz
                 ELSE ((v_ys - 10 + r.joined_after) + time '11:00') AT TIME ZONE c_tz END;
    INSERT INTO users (academy_id, phone, name, password_hash, status, last_login_at, last_active_at, created_at, updated_at)
    VALUES (v_academy, r.ph, r.nm, CASE WHEN r.haspw THEN c_pw END, r.st::user_status,
            v_now - r.seen_days * interval '1 day', v_now - r.seen_days * interval '1 day', v_ts, v_ts)
    RETURNING id INTO v_id;
    INSERT INTO role_assignments (user_id, role, created_at, updated_at)
    SELECT v_id, x::public.role, v_ts, v_ts FROM unnest(r.roles) x;
    INSERT INTO _u VALUES (r.k, v_id);
    INSERT INTO public._dummy_seed VALUES ('users', v_id);
  END LOOP;
  SELECT id INTO u_bilal  FROM _u WHERE k = 'bilal';
  SELECT id INTO u_nida   FROM _u WHERE k = 'nida';
  SELECT id INTO u_ayesha FROM _u WHERE k = 'ayesha';
  SELECT id INTO u_usman  FROM _u WHERE k = 'usman';
  SELECT id INTO u_fatima FROM _u WHERE k = 'fatima';
  SELECT id INTO u_imran  FROM _u WHERE k = 'imran';
  SELECT id INTO u_sadia  FROM _u WHERE k = 'sadia';
  SELECT id INTO u_kamran FROM _u WHERE k = 'kamran';
  SELECT id INTO u_zubair FROM _u WHERE k = 'zubair';

  -- ── 3. Subjects (reuse yours by name; create missing ones) ────────────────
  CREATE TEMP TABLE _s (nm text PRIMARY KEY, id uuid NOT NULL) ON COMMIT DROP;
  FOR r IN SELECT * FROM (VALUES
    ('Mathematics','MATH'), ('Physics','PHY'), ('Chemistry','CHEM'), ('Biology','BIO'),
    ('English','ENG'), ('Urdu','URDU'), ('Computer Science','CS'), ('General Science','GSC')
  ) t(nm, code)
  LOOP
    SELECT id INTO v_id FROM subjects WHERE academy_id = v_academy AND lower(name) = lower(r.nm);
    IF v_id IS NULL THEN
      INSERT INTO subjects (academy_id, name, code, created_at) VALUES (v_academy, r.nm, r.code, (v_ys - 12) + time '10:00')
      RETURNING id INTO v_id;
      INSERT INTO public._dummy_seed VALUES ('subjects', v_id);
    END IF;
    INSERT INTO _s VALUES (r.nm, v_id);
  END LOOP;
  -- an archived subject, to test the archived filter
  IF NOT EXISTS (SELECT 1 FROM subjects WHERE academy_id = v_academy AND lower(name) = 'islamiat') THEN
    INSERT INTO subjects (academy_id, name, code, archived_at, created_at)
    VALUES (v_academy, 'Islamiat', 'ISL', v_now - interval '40 days', (v_ys - 12) + time '10:00')
    RETURNING id INTO v_id;
    INSERT INTO public._dummy_seed VALUES ('subjects', v_id);
  END IF;

  -- ── 4. Classes + class fees ────────────────────────────────────────────────
  CREATE TEMP TABLE _c (k text PRIMARY KEY, id uuid NOT NULL, nm text, lvl int, size int, fee int) ON COMMIT DROP;
  FOR r IN SELECT * FROM (VALUES
    ('g8',  'Grade 8 – A',               8,  'Morning',   35, u_sadia,     4500, 10, false),
    ('g9a', 'Grade 9 – A',               9,  'Morning',   40, u_ayesha,    6000, 12, false),
    ('g9b', 'Grade 9 – B',               9,  'Morning',   40, u_usman,     6000, 12, false),
    ('g10', 'Grade 10 – A',              10, 'Morning',   40, u_fatima,    6500, 12, false),
    ('fsc', 'FSc Pre-Medical – Evening', 11, 'Evening',   30, u_imran,     8000,  9, false),
    ('g9c', 'Grade 9 – C',               9,  'Afternoon', 30, NULL::uuid,  5500,  0, true)
  ) t(k, nm, lvl, shift, cap, ct, fee, size, arch)
  LOOP
    v_nm := r.nm;
    IF NOT r.arch AND EXISTS (SELECT 1 FROM classes WHERE academic_year_id = v_year AND name = v_nm AND archived_at IS NULL) THEN
      v_nm := v_nm || ' (Demo)';  -- you already have a class with this name
    END IF;
    INSERT INTO classes (academy_id, academic_year_id, name, level, shift, capacity, class_teacher_id, archived_at, created_at, updated_at)
    VALUES (v_academy, v_year, v_nm, r.lvl, r.shift, r.cap, r.ct,
            CASE WHEN r.arch THEN (v_arch + time '18:00') AT TIME ZONE c_tz END,
            ((v_ys - 7) + time '10:00') AT TIME ZONE c_tz, ((v_ys - 7) + time '10:00') AT TIME ZONE c_tz)
    RETURNING id INTO v_id;
    INSERT INTO class_fees (class_id, monthly_fee, set_by, set_at, created_at)
    VALUES (v_id, r.fee, v_owner, ((v_ys - 6) + time '12:00') AT TIME ZONE c_tz, ((v_ys - 6) + time '12:00') AT TIME ZONE c_tz);
    INSERT INTO _c VALUES (r.k, v_id, v_nm, r.lvl, r.size, r.fee);
    INSERT INTO public._dummy_seed VALUES ('classes', v_id);
  END LOOP;

  -- ── 5. Class-subjects + teacher assignments ───────────────────────────────
  -- pace: syllabus speed vs expected (≈1 on track, ≈0.8 at risk, ≈0.55 behind)
  -- mode: today = logged today · stale = no log for ~a week · notargets = chapters without target dates
  --       nosyllabus = no books yet · twobooks = textbook + grammar book
  CREATE TEMP TABLE _cs (k serial, id uuid NOT NULL, ck text, class_id uuid, sname text, tid uuid, pace numeric, mode text) ON COMMIT DROP;
  FOR r IN SELECT * FROM (VALUES
    ('g8',  'Mathematics',      'owner',  0.82, 'today'),
    ('g8',  'General Science',  'ayesha', 1.00, 'normal'),
    ('g8',  'English',          'fatima', 1.05, 'today'),
    ('g8',  'Urdu',             'sadia',  0.95, 'normal'),
    ('g8',  'Computer Science', 'kamran', 1.00, 'nosyllabus'),
    ('g9a', 'Physics',          'ayesha', 1.04, 'today'),
    ('g9a', 'Mathematics',      'usman',  1.00, 'today'),
    ('g9a', 'English',          'fatima', 0.97, 'twobooks'),
    ('g9a', 'Chemistry',        'imran',  0.82, 'normal'),
    ('g9a', 'Urdu',             'sadia',  0.58, 'stale'),
    ('g9b', 'Physics',          'ayesha', 0.98, 'normal'),
    ('g9b', 'Mathematics',      'usman',  1.08, 'today'),
    ('g9b', 'English',          'fatima', 1.00, 'normal'),
    ('g9b', 'Chemistry',        'imran',  0.76, 'normal'),
    ('g9b', 'Computer Science', 'sadia',  1.00, 'notargets'),
    ('g10', 'Physics',          'ayesha', 1.02, 'normal'),
    ('g10', 'Mathematics',      'usman',  0.90, 'normal'),
    ('g10', 'English',          'fatima', 1.10, 'today'),
    ('g10', 'Chemistry',        'imran',  1.00, 'today'),
    ('g10', 'Biology',          'sadia',  0.55, 'normal'),
    ('fsc', 'Physics',          'ayesha', 0.98, 'today'),
    ('fsc', 'Chemistry',        'imran',  1.06, 'normal'),
    ('fsc', 'Biology',          'sadia',  0.85, 'normal'),
    ('fsc', 'English',          'fatima', 1.00, 'stale')
  ) t(ck, sn, tk, pace, mode)
  LOOP
    INSERT INTO class_subjects (class_id, subject_id, created_at, updated_at)
    VALUES ((SELECT id FROM _c WHERE k = r.ck), (SELECT id FROM _s WHERE nm = r.sn),
            ((v_ys - 7) + time '10:30') AT TIME ZONE c_tz, ((v_ys - 7) + time '10:30') AT TIME ZONE c_tz)
    RETURNING id INTO v_id;
    v_id2 := (SELECT id FROM _u WHERE k = r.tk);
    IF r.ck = 'g9b' AND r.sn = 'Chemistry' THEN
      -- teacher change mid-year (history kept)
      INSERT INTO class_subject_teachers (class_subject_id, teacher_id, from_date, to_date) VALUES (v_id, u_zubair, v_ys, v_switch - 1);
      INSERT INTO class_subject_teachers (class_subject_id, teacher_id, from_date) VALUES (v_id, v_id2, v_switch);
    ELSE
      INSERT INTO class_subject_teachers (class_subject_id, teacher_id, from_date) VALUES (v_id, v_id2, v_ys);
    END IF;
    INSERT INTO _cs (id, ck, class_id, sname, tid, pace, mode)
    VALUES (v_id, r.ck, (SELECT id FROM _c WHERE k = r.ck), r.sn, v_id2, r.pace, r.mode);
  END LOOP;

  -- ── 6. Students + enrollments ──────────────────────────────────────────────
  CREATE TEMP TABLE _st (id uuid PRIMARY KEY, ck text, idx int, ability numeric, enr uuid) ON COMMIT DROP;
  FOR r IN SELECT k, id, lvl, size FROM _c WHERE size > 0 ORDER BY k LOOP
    FOR v_i IN 1..r.size LOOP
      v_g := v_g + 1;
      v_gender := CASE WHEN (v_g * 3) % 7 < 3 THEN 'female' ELSE 'male' END;
      v_sur    := surnames[(v_g * 7) % array_length(surnames, 1) + 1];
      v_first  := CASE WHEN v_gender = 'female' THEN girls[(v_g * 5) % 18 + 1] ELSE boys[(v_g * 5) % 18 + 1] END;
      v_adm    := v_ys + (v_i % 5);
      IF r.k = 'g8' AND v_i > r.size - 2 THEN v_adm := least(v_today, v_month + (v_i % 2)); END IF;  -- new admissions this month

      v_yr := extract(year FROM v_adm)::int;  -- BR-STU-01: <PREFIX>-<YY>-<NNNN>, per-year counter
      INSERT INTO registration_counters (academy_id, year, last_value) VALUES (v_academy, v_yr, 1)
      ON CONFLICT (academy_id, year) DO UPDATE SET last_value = registration_counters.last_value + 1
      RETURNING last_value INTO v_n;
      v_reg := v_prefix || '-' || right(v_yr::text, 2) || '-' || lpad(v_n::text, 4, '0');

      INSERT INTO students (academy_id, registration_no, name, guardian_name, gender, dob, address, notes, admission_date, created_at, updated_at)
      VALUES (v_academy, v_reg, v_first || ' ' || v_sur, fathers[(v_g * 11) % 15 + 1] || ' ' || v_sur, v_gender,
              make_date(v_sy - r.lvl - 5, 1 + v_g % 12, 1 + v_g % 27),
              'House ' || (10 + v_g * 7 % 290) || ', Street ' || (1 + v_g % 18) || ', ' || places[v_g % 10 + 1] || ', Lahore',
              CASE v_g % 9 WHEN 0 THEN 'Needs extra help with written work.' WHEN 4 THEN 'Asthmatic — keeps an inhaler in bag.' END,
              v_adm, (v_adm + time '11:00') AT TIME ZONE c_tz, (v_adm + time '11:00') AT TIME ZONE c_tz)
      RETURNING id INTO v_id;
      INSERT INTO enrollments (student_id, class_id, roll_no, from_date, created_at)
      VALUES (v_id, r.id, v_i::text, v_adm, (v_adm + time '11:00') AT TIME ZONE c_tz)
      RETURNING id INTO v_id2;
      INSERT INTO _st VALUES (v_id, r.k, v_i,
        CASE WHEN v_g % 11 = 0 THEN 0.30 ELSE round((0.48 + random() * 0.47)::numeric, 2) END, v_id2);
      INSERT INTO public._dummy_seed VALUES ('students', v_id);
    END LOOP;
  END LOOP;

  SELECT id INTO s_own1 FROM _st WHERE ck = 'g8'  AND idx = 1;
  SELECT id INTO s_own2 FROM _st WHERE ck = 'g10' AND idx = 1;
  SELECT id INTO s_ali  FROM _st WHERE ck = 'g9a' AND idx = 1;
  SELECT id INTO s_sara FROM _st WHERE ck = 'g10' AND idx = 2;
  SELECT id INTO s_mal1 FROM _st WHERE ck = 'g8'  AND idx = 2;
  SELECT id INTO s_mal2 FROM _st WHERE ck = 'fsc' AND idx = 1;
  SELECT id INTO s_mv   FROM _st WHERE ck = 'g9b' AND idx = 3;
  SELECT id INTO s_rem1 FROM _st WHERE ck = 'g10' AND idx = 12;
  SELECT id INTO s_rem2 FROM _st WHERE ck = 'fsc' AND idx = 9;
  SELECT id INTO s_excl FROM _st WHERE ck = 'g9a' AND idx = 5;

  -- Named families
  UPDATE students SET name = 'Ibrahim ' || v_owner_sur, gender = 'male',   guardian_name = v_owner_nm WHERE id = s_own1;
  UPDATE students SET name = 'Hania '   || v_owner_sur, gender = 'female', guardian_name = v_owner_nm WHERE id = s_own2;
  UPDATE students SET name = 'Ali Raza',  gender = 'male',   guardian_name = 'Raza Ahmed' WHERE id = s_ali;
  UPDATE students SET name = 'Sara Raza', gender = 'female', guardian_name = 'Raza Ahmed' WHERE id = s_sara;
  UPDATE students SET name = split_part(name, ' ', 1) || ' Malik', guardian_name = 'Tariq Malik' WHERE id IN (s_mal1, s_mal2);

  -- Grade 9 – C was merged into 9 – B: its two students show the move history
  FOR r IN SELECT x.id, x.enr, x.idx, s.admission_date FROM _st x JOIN students s ON s.id = x.id
           WHERE x.ck = 'g9b' AND x.idx IN (11, 12) LOOP
    UPDATE enrollments SET from_date = v_arch WHERE id = r.enr;
    INSERT INTO enrollments (student_id, class_id, roll_no, from_date, to_date)
    VALUES (r.id, (SELECT id FROM _c WHERE k = 'g9c'), (r.idx - 10)::text, r.admission_date, v_arch - 1);
  END LOOP;

  -- One student moved 9 – B → 9 – A last month
  UPDATE enrollments SET to_date = v_mv - 1 WHERE id = (SELECT enr FROM _st WHERE id = s_mv);
  INSERT INTO enrollments (student_id, class_id, roll_no, from_date) VALUES (s_mv, (SELECT id FROM _c WHERE k = 'g9a'), '13', v_mv);

  -- Removed students: one left this month, one transferred earlier
  UPDATE students SET status = 'removed', removed_reason = 'left', removed_note = 'Family shifted abroad', removed_on = v_month WHERE id = s_rem1;
  UPDATE enrollments SET to_date = v_month WHERE id = (SELECT enr FROM _st WHERE id = s_rem1);
  UPDATE students SET status = 'removed', removed_reason = 'transferred', removed_note = 'Moved to a school in Islamabad', removed_on = v_rm WHERE id = s_rem2;
  UPDATE enrollments SET to_date = v_rm WHERE id = (SELECT enr FROM _st WHERE id = s_rem2);

  -- Subject exemption: overseas student does not take Urdu
  INSERT INTO student_subject_exclusions (enrollment_id, class_subject_id)
  SELECT (SELECT enr FROM _st WHERE id = s_excl), cs.id FROM _cs cs WHERE cs.ck = 'g9a' AND cs.sname = 'Urdu';
  UPDATE students SET notes = 'Returned from Dubai — exempt from Urdu.' WHERE id = s_excl;

  -- Personal fees (override the class fee)
  INSERT INTO student_fees (student_id, monthly_fee, note, set_by, set_at) VALUES
    (s_sara, 5000, 'Sibling discount', v_owner, ((v_ys - 2) + time '12:00') AT TIME ZONE c_tz),
    ((SELECT id FROM _st WHERE ck = 'g9b' AND idx = 2), 3000, 'Staff child — 50%', v_owner, ((v_ys - 2) + time '12:00') AT TIME ZONE c_tz),
    ((SELECT id FROM _st WHERE ck = 'fsc' AND idx = 3), 0, 'Full scholarship (Hafiz-e-Quran)', v_owner, ((v_ys - 2) + time '12:00') AT TIME ZONE c_tz);

  -- ── 7. Parent accounts + links ────────────────────────────────────────────
  -- You (owner) are parent of two demo children
  INSERT INTO parent_links (parent_user_id, student_id, relation) VALUES (v_owner, s_own1, 'guardian'), (v_owner, s_own2, 'guardian');

  -- Raza family: two children, both parents have accounts
  INSERT INTO users (academy_id, phone, name, password_hash, last_login_at, last_active_at, created_at)
  VALUES (v_academy, '+923990010001', 'Raza Ahmed', c_pw, v_now - interval '3 hours', v_now - interval '3 hours', (v_ys + time '12:00') AT TIME ZONE c_tz)
  RETURNING id INTO u_raza;
  INSERT INTO users (academy_id, phone, name, password_hash, last_login_at, last_active_at, created_at)
  VALUES (v_academy, '+923990010002', 'Samina Raza', c_pw, v_now - interval '2 days', v_now - interval '2 days', (v_ys + time '12:00') AT TIME ZONE c_tz)
  RETURNING id INTO v_id;
  INSERT INTO users (academy_id, phone, name, password_hash, last_login_at, last_active_at, created_at)
  VALUES (v_academy, '+923990010003', 'Tariq Malik', c_pw, v_now - interval '9 days', v_now - interval '9 days', (v_ys + time '12:00') AT TIME ZONE c_tz)
  RETURNING id INTO v_id2;
  INSERT INTO role_assignments (user_id, role) VALUES (u_raza, 'parent'), (v_id, 'parent'), (v_id2, 'parent');
  INSERT INTO public._dummy_seed VALUES ('users', u_raza), ('users', v_id), ('users', v_id2);
  INSERT INTO parent_links (parent_user_id, student_id, relation) VALUES
    (u_raza, s_ali, 'father'), (u_raza, s_sara, 'father'), (v_id, s_ali, 'mother'), (v_id, s_sara, 'mother'),
    (v_id2, s_mal1, 'father'), (v_id2, s_mal2, 'father');

  -- Everyone else: one father account each (every 4th has not set a password yet);
  -- two children also have a mother account; one child has no parent account at all.
  FOR r IN SELECT x.id, x.ck, x.idx, s.guardian_name, s.admission_date, split_part(s.name, ' ', 2) AS sur
           FROM _st x JOIN students s ON s.id = x.id
           WHERE x.id NOT IN (s_own1, s_own2, s_ali, s_sara, s_mal1, s_mal2)
             AND NOT (x.ck = 'g9b' AND x.idx = 5)
           ORDER BY x.ck, x.idx
  LOOP
    v_p := v_p + 1;
    INSERT INTO users (academy_id, phone, name, password_hash, status, last_login_at, last_active_at, created_at)
    VALUES (v_academy, '+92399001' || lpad(v_p::text, 4, '0'), r.guardian_name,
            CASE WHEN v_p % 4 <> 0 THEN c_pw END,
            CASE WHEN r.id = s_rem1 THEN 'deactivated' ELSE 'active' END::user_status,
            CASE WHEN v_p % 4 <> 0 THEN v_now - (random() * 25) * interval '1 day' END,
            CASE WHEN v_p % 4 <> 0 THEN v_now - (random() * 25) * interval '1 day' END,
            (r.admission_date + time '12:00') AT TIME ZONE c_tz)
    RETURNING id INTO v_id;
    INSERT INTO role_assignments (user_id, role) VALUES (v_id, 'parent');
    INSERT INTO parent_links (parent_user_id, student_id, relation) VALUES (v_id, r.id, 'father');
    INSERT INTO public._dummy_seed VALUES ('users', v_id);
    IF (r.ck = 'g9a' AND r.idx = 3) OR (r.ck = 'g10' AND r.idx = 4) THEN
      v_p := v_p + 1;
      INSERT INTO users (academy_id, phone, name, password_hash, last_login_at, last_active_at, created_at)
      VALUES (v_academy, '+92399001' || lpad(v_p::text, 4, '0'), mothers[v_p % 12 + 1] || ' ' || r.sur, c_pw,
              v_now - interval '1 day', v_now - interval '1 day', (r.admission_date + time '12:00') AT TIME ZONE c_tz)
      RETURNING id INTO v_id;
      INSERT INTO role_assignments (user_id, role) VALUES (v_id, 'parent');
      INSERT INTO parent_links (parent_user_id, student_id, relation) VALUES (v_id, r.id, 'mother');
      INSERT INTO public._dummy_seed VALUES ('users', v_id);
    END IF;
  END LOOP;

  -- ── 8. Fee rows: every month of the year so far (the app's own generation rule) ──
  v_m := v_ysm;
  WHILE v_m <= v_month LOOP
    INSERT INTO fee_rows (academy_id, student_id, class_id, month, amount, created_at, updated_at)
    SELECT DISTINCT ON (s.id) s.academy_id, s.id, e.class_id, v_m, coalesce(sf.monthly_fee, cf.monthly_fee, 0),
           (v_m + time '00:05') AT TIME ZONE c_tz, (v_m + time '00:05') AT TIME ZONE c_tz
    FROM students s
    JOIN _st x ON x.id = s.id
    JOIN enrollments e ON e.student_id = s.id
    LEFT JOIN student_fees sf ON sf.student_id = s.id
    LEFT JOIN class_fees cf ON cf.class_id = e.class_id
    WHERE e.from_date <= CASE WHEN v_fee_join THEN (v_m + interval '1 month' - interval '1 day')::date ELSE v_m END
      AND (e.to_date IS NULL OR e.to_date >= v_m)
    ORDER BY s.id, (e.from_date <= v_m) DESC, e.from_date DESC
    ON CONFLICT (student_id, month) DO NOTHING;
    v_m := (v_m + interval '1 month')::date;
  END LOOP;

  -- Paid: ~98% of older months, ~90% last month, ~45% this month.
  -- Three defaulters have not paid for the last 3 months (→ "Unpaid 2+ months").
  -- Your own two demo children are paid up to last month, this month unpaid.
  UPDATE fee_rows f SET
    status = 'paid',
    marked_by = CASE floor(random() * 3)::int WHEN 0 THEN v_owner WHEN 1 THEN u_bilal ELSE coalesce(c.class_teacher_id, u_bilal) END,
    marked_at = least(v_now - interval '10 minutes',
                      ((f.month + CASE WHEN f.month = v_month THEN floor(random() * (v_today - v_month + 1))::int ELSE 2 + floor(random() * 14)::int END)
                       + time '09:00' + random() * interval '8 hours') AT TIME ZONE c_tz),
    note = (ARRAY[NULL, NULL, NULL, 'Cash at office', 'Paid via JazzCash', 'Bank transfer', 'Paid via Easypaisa'])[1 + floor(random() * 7)::int],
    version = 2
  FROM classes c, _st x
  WHERE c.id = f.class_id AND x.id = f.student_id AND f.amount > 0
    AND CASE
      WHEN x.id IN (s_own1, s_own2) THEN f.month < v_month
      WHEN (x.ck, x.idx) IN (('g9b', 6), ('g10', 7), ('fsc', 4)) THEN f.month < (v_month - interval '2 months')::date
      WHEN f.month < v_prev THEN random() < 0.985
      WHEN f.month = v_prev THEN random() < 0.90
      ELSE random() < 0.45
    END;

  -- Waived: full scholarship, the student who left this month, one hardship case
  UPDATE fee_rows SET status = 'waived', waive_reason = 'Full scholarship (Hafiz-e-Quran)', marked_by = v_owner,
         marked_at = least(v_now, (month + 1 + time '10:00') AT TIME ZONE c_tz), version = 2
  WHERE student_id IN (SELECT id FROM _st) AND amount = 0;
  UPDATE fee_rows SET status = 'waived', waive_reason = 'Left at the start of the month', marked_by = v_owner, note = NULL,
         marked_at = least(v_now, (v_month + time '12:00') AT TIME ZONE c_tz), version = 2
  WHERE student_id = s_rem1 AND month = v_month;
  UPDATE fee_rows SET status = 'waived', waive_reason = 'Hardship — father hospitalised', marked_by = v_owner, note = NULL,
         marked_at = (v_prev + 6 + time '13:00') AT TIME ZONE c_tz, version = 2
  WHERE student_id = (SELECT id FROM _st WHERE ck = 'g9a' AND idx = 8) AND month = v_prev;

  -- ── 9. Salaries ───────────────────────────────────────────────────────────
  INSERT INTO salary_settings (user_id, monthly_salary, effective_from, set_by, created_at)
  SELECT x.u, x.amt, x.f, v_owner, ((v_ys - 3) + time '12:00') AT TIME ZONE c_tz
  FROM (VALUES (u_bilal, 40000, v_ysm), (u_nida, 38000, v_ysm), (u_ayesha, 55000, v_ysm), (u_usman, 60000, v_ysm),
               (u_fatima, 50000, v_ysm), (u_imran, 52000, v_ysm), (u_sadia, 45000, v_ysm), (u_zubair, 48000, v_ysm),
               (u_kamran, 35000, v_prev)) x(u, amt, f);
  IF v_prev > v_ysm THEN  -- a raise from last month
    INSERT INTO salary_settings (user_id, monthly_salary, effective_from, set_by, created_at)
    VALUES (u_ayesha, 60000, v_prev, v_owner, ((v_prev - 5) + time '12:00') AT TIME ZONE c_tz);
  END IF;
  INSERT INTO salary_settings (user_id, monthly_salary, effective_from, set_by)  -- a scheduled raise next month
  VALUES (u_fatima, 55000, v_next, v_owner);

  INSERT INTO salary_rows (academy_id, user_id, month, amount, status, paid_on, note, marked_by, created_at)
  SELECT v_academy, u.id, m.m, ss.monthly_salary,
         CASE WHEN m.m < v_prev OR (m.m = v_prev AND u.id <> u_sadia) OR (m.m = v_month AND u.id = u_usman) THEN 'paid' ELSE 'pending' END::salary_status,
         CASE WHEN m.m = v_month AND u.id = u_usman THEN v_today
              WHEN m.m < v_prev OR (m.m = v_prev AND u.id <> u_sadia) THEN least(v_today, (m.m + interval '1 month')::date + (u.n % 3)::int) END,
         CASE WHEN m.m = v_month AND u.id = u_usman THEN 'Advance — family wedding'
              WHEN m.m < v_month AND u.n % 4 = 0 THEN 'Bank transfer' END,
         CASE WHEN m.m < v_prev OR (m.m = v_prev AND u.id <> u_sadia) OR (m.m = v_month AND u.id = u_usman) THEN v_owner END,
         (m.m + time '00:05') AT TIME ZONE c_tz
  FROM (SELECT g::date AS m FROM generate_series(v_ysm::timestamp, v_month::timestamp, interval '1 month') g) m
  CROSS JOIN (SELECT id, row_number() OVER (ORDER BY k) AS n FROM _u WHERE k <> 'owner') u
  JOIN LATERAL (SELECT ss.monthly_salary FROM salary_settings ss WHERE ss.user_id = u.id AND ss.effective_from <= m.m
                ORDER BY ss.effective_from DESC LIMIT 1) ss ON true
  WHERE (u.id <> u_zubair OR m.m <= date_trunc('month', v_switch)::date)
    AND (u.id <> u_nida OR m.m <= (v_ysm + interval '4 months')::date);

  -- ── 10. Syllabus: books → chapters (with target dates) → topics ─────────
  CREATE TEMP TABLE _syl (subj text, chno int, title text, topics text[]) ON COMMIT DROP;
  INSERT INTO _syl VALUES
    ('Physics', 1, 'Physical quantities and measurement', ARRAY['SI units','Prefixes','Scientific notation','Measuring instruments','Significant figures']),
    ('Physics', 2, 'Kinematics', ARRAY['Distance and displacement','Speed and velocity','Acceleration','Graphs of motion','Equations of motion']),
    ('Physics', 3, 'Dynamics', ARRAY['Newton''s first law','Newton''s second law','Newton''s third law','Momentum','Friction']),
    ('Physics', 4, 'Turning effect of forces', ARRAY['Moment of a force','Principle of moments','Centre of mass','Equilibrium']),
    ('Physics', 5, 'Gravitation', ARRAY['Law of gravitation','Mass of the Earth','Variation of g','Artificial satellites']),
    ('Physics', 6, 'Work and energy', ARRAY['Work','Kinetic energy','Potential energy','Conservation of energy','Power']),
    ('Physics', 7, 'Properties of matter', ARRAY['Kinetic molecular model','Density','Pressure','Hooke''s law']),
    ('Mathematics', 1, 'Matrices and determinants', ARRAY['Types of matrices','Addition and subtraction','Multiplication','Determinant','Inverse of a matrix']),
    ('Mathematics', 2, 'Real and complex numbers', ARRAY['Properties of real numbers','Radicals','Laws of exponents','Complex numbers']),
    ('Mathematics', 3, 'Logarithms', ARRAY['Scientific notation','Laws of logarithms','Common logarithms','Applications']),
    ('Mathematics', 4, 'Algebraic expressions', ARRAY['Algebraic formulas','Surds','Rationalisation']),
    ('Mathematics', 5, 'Factorisation', ARRAY['Factor theorem','Remainder theorem','Cubic polynomials']),
    ('Mathematics', 6, 'Linear equations and inequalities', ARRAY['Solving linear equations','Equations with absolute value','Inequalities','Graphs']),
    ('Mathematics', 7, 'Geometry', ARRAY['Congruent triangles','Parallelograms','Line bisectors','Practical geometry']),
    ('Chemistry', 1, 'Fundamentals of chemistry', ARRAY['Branches of chemistry','Atomic and molecular mass','Mole concept','Chemical calculations']),
    ('Chemistry', 2, 'Structure of atoms', ARRAY['Atomic models','Electronic configuration','Isotopes','Uses of isotopes']),
    ('Chemistry', 3, 'Periodic table', ARRAY['Periods and groups','Periodic properties','Shielding effect','Trends']),
    ('Chemistry', 4, 'Chemical bonding', ARRAY['Ionic bond','Covalent bond','Dative bond','Metallic bond','Intermolecular forces']),
    ('Chemistry', 5, 'Physical states of matter', ARRAY['Gas laws','Liquids','Solids','Allotropes']),
    ('Chemistry', 6, 'Solutions', ARRAY['Concentration units','Solubility','Colloids and suspensions']),
    ('Biology', 1, 'Introduction to biology', ARRAY['Branches of biology','Levels of organisation','Careers in biology']),
    ('Biology', 2, 'Solving a biological problem', ARRAY['Scientific method','Data analysis','Ratio and proportion']),
    ('Biology', 3, 'Biodiversity', ARRAY['Classification','Five kingdoms','Binomial nomenclature','Conservation']),
    ('Biology', 4, 'Cells and tissues', ARRAY['Microscopy','Cell structure','Organelles','Animal and plant tissues']),
    ('Biology', 5, 'Cell cycle', ARRAY['Mitosis','Meiosis','Apoptosis and necrosis']),
    ('Biology', 6, 'Enzymes', ARRAY['Characteristics of enzymes','Mechanism of action','Factors affecting rate']),
    ('Biology', 7, 'Bioenergetics', ARRAY['ATP','Photosynthesis','Respiration']),
    ('English', 1, 'The Saviour of Mankind', ARRAY['Reading','Vocabulary','Comprehension questions','Summary']),
    ('English', 2, 'Patriotism', ARRAY['Reading','Tenses','Essay writing']),
    ('English', 3, 'Media and its impact', ARRAY['Reading','Active and passive voice','Letter writing']),
    ('English', 4, 'Daffodils (poem)', ARRAY['Reading','Poetic devices','Stanza explanation']),
    ('English', 5, 'Hazrat Asma', ARRAY['Reading','Direct and indirect speech','Story writing']),
    ('English', 6, 'Sultan Ahmad Mosque', ARRAY['Reading','Punctuation','Dialogue writing']),
    ('Urdu', 1, 'Hamd', ARRAY['Parhai','Mushkil alfaaz','Markazi khayal']),
    ('Urdu', 2, 'Nazm: Iqbal', ARRAY['Tashreeh','Shair ka taaruf','Sawal jawab']),
    ('Urdu', 3, 'Mazmoon: Hamari Qaumi Zuban', ARRAY['Parhai','Khulasa','Sawal jawab']),
    ('Urdu', 4, 'Qawaid', ARRAY['Ism','Fail','Harf','Muhavray']),
    ('Urdu', 5, 'Insha', ARRAY['Khat','Darkhwast','Mazmoon nigari']),
    ('Computer Science', 1, 'Problem solving', ARRAY['Algorithms','Flowcharts','Pseudocode']),
    ('Computer Science', 2, 'Binary systems', ARRAY['Number systems','Conversions','Binary arithmetic']),
    ('Computer Science', 3, 'Networks', ARRAY['Topologies','Protocols','The internet']),
    ('Computer Science', 4, 'Data and privacy', ARRAY['Ethics','Cyber security','Passwords']),
    ('Computer Science', 5, 'Programming basics', ARRAY['Variables','Conditions','Loops']),
    ('General Science', 1, 'Living things', ARRAY['Characteristics of life','Cells','Classification']),
    ('General Science', 2, 'Human body', ARRAY['Digestive system','Respiratory system','Circulatory system']),
    ('General Science', 3, 'Matter', ARRAY['States of matter','Elements and compounds','Mixtures']),
    ('General Science', 4, 'Energy', ARRAY['Forms of energy','Heat','Light','Sound']),
    ('General Science', 5, 'Earth and space', ARRAY['Solar system','Seasons','Eclipses']),
    ('General Science', 6, 'Electricity', ARRAY['Circuits','Conductors and insulators','Safety']),
    ('English Grammar', 1, 'Parts of speech', ARRAY['Nouns and pronouns','Adjectives and adverbs','Prepositions']),
    ('English Grammar', 2, 'Sentence structure', ARRAY['Clauses','Phrases','Sentence types']),
    ('English Grammar', 3, 'Composition', ARRAY['Paragraph writing','Comprehension','Precis']);

  v_span := (v_ye - v_ys) - 45;  -- plan to finish ~6 weeks before the year ends
  FOR r IN SELECT * FROM _cs WHERE mode <> 'nosyllabus' ORDER BY k LOOP
    INSERT INTO books (class_subject_id, title, "order") VALUES (r.id, r.sname || ' — Punjab Textbook', 0) RETURNING id INTO v_book;
    SELECT count(*) INTO v_nch FROM _syl WHERE subj = r.sname;
    FOR r2 IN SELECT * FROM _syl WHERE subj = r.sname ORDER BY chno LOOP
      v_target := CASE WHEN r.mode = 'notargets' THEN NULL ELSE v_ys + round(r2.chno::numeric / v_nch * v_span)::int END;
      INSERT INTO chapters (book_id, title, "order", target_date)
      VALUES (v_book, 'Ch ' || r2.chno || ' · ' || r2.title, r2.chno - 1, v_target) RETURNING id INTO v_ch;
      INSERT INTO topics (chapter_id, title, "order", size)
      SELECT v_ch, t.title, (t.ord - 1)::int, 1 + floor(random() * 3)::int FROM unnest(r2.topics) WITH ORDINALITY t(title, ord);
    END LOOP;
    IF r.mode = 'twobooks' THEN
      INSERT INTO books (class_subject_id, title, "order") VALUES (r.id, 'English — Grammar & Composition', 1) RETURNING id INTO v_book;
      FOR r2 IN SELECT * FROM _syl WHERE subj = 'English Grammar' ORDER BY chno LOOP
        INSERT INTO chapters (book_id, title, "order") VALUES (v_book, r2.title, r2.chno - 1) RETURNING id INTO v_ch;
        INSERT INTO topics (chapter_id, title, "order", size)
        SELECT v_ch, t.title, (t.ord - 1)::int, 1 FROM unnest(r2.topics) WITH ORDINALITY t(title, ord);
      END LOOP;
    END IF;
    IF r.ck = 'g10' AND r.sname = 'Physics' THEN  -- an archived chapter (moved to next year's syllabus)
      INSERT INTO chapters (book_id, title, "order", archived_at)
      VALUES ((SELECT id FROM books WHERE class_subject_id = r.id AND "order" = 0), 'Ch 8 · Sound (moved to FSc)', 99, v_now - interval '20 days')
      RETURNING id INTO v_ch;
      INSERT INTO topics (chapter_id, title, "order", size, archived_at) VALUES
        (v_ch, 'Sound waves', 0, 2, v_now - interval '20 days'), (v_ch, 'Echo', 1, 1, v_now - interval '20 days');
    END IF;
  END LOOP;

  -- Topics in teaching order per class-subject
  CREATE TEMP TABLE _t (cs_id uuid, seq int, topic_id uuid, chapter_id uuid, title text) ON COMMIT DROP;
  INSERT INTO _t
  SELECT b.class_subject_id,
         row_number() OVER (PARTITION BY b.class_subject_id ORDER BY b."order", c."order", t."order")::int,
         t.id, c.id, t.title
  FROM books b
  JOIN chapters c ON c.book_id = b.id AND c.archived_at IS NULL
  JOIN topics t ON t.chapter_id = c.id AND t.archived_at IS NULL
  WHERE b.class_subject_id IN (SELECT id FROM _cs) AND b.archived_at IS NULL;

  -- ── 11. Lesson logs (+ topic progress derived from them, like the app) ────
  FOR r IN SELECT * FROM _cs WHERE mode <> 'nosyllabus' ORDER BY k LOOP
    v_last := CASE r.mode
      WHEN 'today' THEN (SELECT max(d) FROM _cal WHERE working AND d <= v_today)
      WHEN 'stale' THEN (SELECT d FROM _cal WHERE working AND d < v_today ORDER BY d DESC OFFSET 6 LIMIT 1)
      ELSE (SELECT max(d) FROM _cal WHERE working AND d < v_today) END;
    SELECT array_agg(d ORDER BY d) INTO v_w FROM _cal WHERE working AND d <= v_last;
    v_wn := coalesce(array_length(v_w, 1), 0);
    CONTINUE WHEN v_wn = 0;
    SELECT count(*) INTO v_total FROM _t WHERE cs_id = r.id;

    -- expected share today ≈ working days elapsed ÷ working days to the last target
    SELECT max(c.target_date) INTO v_target FROM chapters c JOIN books b ON b.id = c.book_id
    WHERE b.class_subject_id = r.id AND c.archived_at IS NULL;
    IF v_target IS NULL THEN v_exp := 0.6;
    ELSE v_exp := (SELECT count(*) FROM _cal WHERE working AND d <= v_today)::numeric
                  / greatest(1, (SELECT count(*) FROM _cal WHERE working AND d <= v_target));
    END IF;
    v_exp := v_exp * 1.08;  -- calibrated: the app's chapter-target interpolation runs ~8% ahead of this estimate
    v_done := least(v_total - 1, greatest(1, round(v_total * least(1, v_exp) * r.pace)::int));

    -- completed topic i is taught on working day ceil(i × days ÷ done) → the last one lands on v_last
    INSERT INTO lesson_logs (class_subject_id, teacher_id, date, note, created_at, updated_at)
    SELECT r.id,
           CASE WHEN r.ck = 'g9b' AND r.sname = 'Chemistry' AND q.dd < v_switch THEN u_zubair ELSE r.tid END,
           q.dd,
           CASE WHEN random() < 0.12 THEN (ARRAY['Extra examples on the board.','Students found this hard — will revise.','Covered quickly; good participation.','Quiz at the end of the period.'])[1 + floor(random() * 4)::int] END,
           least(v_now, (q.dd + time '15:00') AT TIME ZONE c_tz), least(v_now, (q.dd + time '15:00') AT TIME ZONE c_tz)
    FROM (SELECT DISTINCT v_w[greatest(1, ceil(i::numeric * v_wn / v_done)::int)] AS dd FROM generate_series(1, v_done) i) q;

    INSERT INTO lesson_log_topics (lesson_log_id, topic_id, status, pages)
    SELECT l.id, t.topic_id, 'completed',
           CASE WHEN random() < 0.5 THEN 'pp. ' || (t.seq * 6) || '–' || (t.seq * 6 + 4) END
    FROM _t t
    JOIN lesson_logs l ON l.class_subject_id = r.id AND l.date = v_w[greatest(1, ceil(t.seq::numeric * v_wn / v_done)::int)]
    WHERE t.cs_id = r.id AND t.seq <= v_done;

    -- the next topic is in progress (started in the latest lesson)
    INSERT INTO lesson_log_topics (lesson_log_id, topic_id, status)
    SELECT l.id, t.topic_id, 'started'
    FROM _t t JOIN lesson_logs l ON l.class_subject_id = r.id AND l.date = v_last
    WHERE t.cs_id = r.id AND t.seq = v_done + 1;

    -- a few "no lesson" days (test, revision, teacher absent, event …)
    INSERT INTO lesson_logs (class_subject_id, teacher_id, date, no_lesson_reason, note, created_at, updated_at)
    SELECT r.id,
           CASE WHEN r.ck = 'g9b' AND r.sname = 'Chemistry' AND q.dd < v_switch THEN u_zubair ELSE r.tid END,
           q.dd, q.reason,
           CASE q.reason WHEN 'test' THEN 'Class test held' WHEN 'revision' THEN 'Revision of previous chapter'
                         WHEN 'teacher_absent' THEN 'Teacher on leave' WHEN 'event' THEN 'Sports day' ELSE 'Short day — parent-teacher meeting' END,
           (q.dd + time '15:00') AT TIME ZONE c_tz, (q.dd + time '15:00') AT TIME ZONE c_tz
    FROM (SELECT v_w[1 + floor(random() * (v_wn - 1))::int] AS dd,
                 (ARRAY['test','revision','teacher_absent','event','other']::no_lesson_reason[])[1 + floor(random() * 5)::int] AS reason
          FROM generate_series(1, 3)) q
    ON CONFLICT (class_subject_id, date) DO NOTHING;
  END LOOP;

  INSERT INTO topic_progress (class_subject_id, topic_id, status, completed_on)
  SELECT l.class_subject_id, llt.topic_id,
         CASE WHEN bool_or(llt.status = 'completed') THEN 'completed' ELSE 'started' END::topic_status,
         min(l.date) FILTER (WHERE llt.status = 'completed')
  FROM lesson_log_topics llt JOIN lesson_logs l ON l.id = llt.lesson_log_id
  WHERE l.class_subject_id IN (SELECT id FROM _cs)
  GROUP BY l.class_subject_id, llt.topic_id;

  -- ── 12. Weekly plans (2 weeks ago, last week, this week) + comments ───────
  FOR r IN SELECT * FROM _cs WHERE mode <> 'nosyllabus' ORDER BY k LOOP
    FOR v_i IN 0..2 LOOP
      v_d := v_ws - 7 * (2 - v_i);
      CONTINUE WHEN v_d < v_ys;
      IF v_i = 2 AND r.k % 6 = 5 THEN CONTINUE; END IF;  -- this week: not started yet
      v_status := CASE WHEN v_i = 2 AND r.k % 6 = 4 THEN 'draft' ELSE 'submitted' END;
      v_late := (r.k + v_i) % 5 = 0;
      v_ts := CASE WHEN v_status = 'draft' THEN NULL
                   WHEN v_late THEN least(v_now, ((v_d + v_dl_wd - 1) + v_dl_time + interval '5 hours 20 minutes') AT TIME ZONE c_tz)
                   ELSE least(v_now, ((v_d - 2) + time '17:30') AT TIME ZONE c_tz) END;
      INSERT INTO weekly_plans (class_subject_id, teacher_id, week_start, note, status, submitted_at, is_late, created_at, updated_at)
      VALUES (r.id, r.tid, v_d,
              (ARRAY['Revise the previous chapter on Saturday.','Short quiz on Thursday.','Finish exercise questions in class.', NULL])[1 + (r.k + v_i) % 4],
              v_status, v_ts,
              coalesce(v_ts > ((v_d + v_dl_wd - 1) + v_dl_time) AT TIME ZONE c_tz, false),
              least(v_now, ((v_d - 2) + time '16:00') AT TIME ZONE c_tz), least(v_now, ((v_d - 2) + time '16:00') AT TIME ZONE c_tz))
      RETURNING id INTO v_id;
      -- planned = topics finished that week + the next ones not yet done (3 ahead for this week)
      SELECT coalesce(max(t.seq), 0) INTO v_n FROM _t t
      JOIN topic_progress tp ON tp.class_subject_id = r.id AND tp.topic_id = t.topic_id
      WHERE t.cs_id = r.id AND tp.status = 'completed' AND tp.completed_on <= v_d + 6;
      INSERT INTO weekly_plan_topics (weekly_plan_id, topic_id)
      SELECT v_id, t.topic_id FROM _t t
      LEFT JOIN topic_progress tp ON tp.class_subject_id = r.id AND tp.topic_id = t.topic_id
      WHERE t.cs_id = r.id
        AND ((tp.completed_on BETWEEN v_d AND v_d + 6) OR t.seq BETWEEN v_n + 1 AND v_n + CASE WHEN v_i = 2 THEN 3 ELSE 1 END);
    END LOOP;
  END LOOP;

  INSERT INTO plan_comments (weekly_plan_id, author_id, text, created_at, updated_at)
  SELECT p.id, x.author, x.txt, least(v_now, (v_ws - 5 + x.hr) AT TIME ZONE c_tz), least(v_now, (v_ws - 5 + x.hr) AT TIME ZONE c_tz)
  FROM (VALUES
    ('g9a', 'Physics',     v_owner,  'Good pace. Please add a short revision quiz before the monthly test.', time '11:00'),
    ('g9a', 'Physics',     u_ayesha, 'Noted — quiz added for Thursday.',                                       time '13:30'),
    ('g10', 'Biology',     u_bilal,  'This subject is behind. Can you plan two extra periods this week?',      time '10:15'),
    ('g10', 'Biology',     u_sadia,  'Yes, I will take Saturday periods for Biology.',                         time '12:40'),
    ('g8',  'Mathematics', u_bilal,  'Please include factorisation practice before the test.',                time '09:45'),
    ('g9b', 'Chemistry',   v_owner,  'Catch up on chapter 3 — students are struggling with periodic trends.',  time '16:20')
  ) x(ck, sn, author, txt, hr)
  JOIN _cs cs ON cs.ck = x.ck AND cs.sname = x.sn
  JOIN weekly_plans p ON p.class_subject_id = cs.id AND p.week_start = v_ws - 7;

  -- ── 13. Homework ───────────────────────────────────────────────────────────
  INSERT INTO homework (class_subject_id, lesson_log_id, title, details, due_date, created_by, created_at, updated_at)
  SELECT cs.id, l.id,
         cs.sname || ': ' || (ARRAY['exercise questions 1–8','worksheet','short questions','revision notes'])[1 + cs.k % 4],
         'Topic: ' || coalesce(t.title, 'current chapter') || '. Write neatly in your notebook.',
         v_ws - 4, cs.tid,
         ((v_ws - 7) + time '14:00') AT TIME ZONE c_tz, ((v_ws - 7) + time '14:00') AT TIME ZONE c_tz
  FROM _cs cs
  LEFT JOIN LATERAL (SELECT ll.id, ll.date FROM lesson_logs ll WHERE ll.class_subject_id = cs.id AND ll.no_lesson_reason IS NULL AND ll.date <= v_ws - 7
                     ORDER BY ll.date DESC LIMIT 1) l ON true
  LEFT JOIN LATERAL (SELECT tt.title FROM lesson_log_topics x JOIN _t tt ON tt.topic_id = x.topic_id WHERE x.lesson_log_id = l.id LIMIT 1) t ON true
  WHERE cs.mode <> 'nosyllabus';

  INSERT INTO homework (class_subject_id, lesson_log_id, title, details, due_date, created_by, created_at, updated_at)
  SELECT cs.id, l.id,
         cs.sname || ': ' || (ARRAY['solve the review questions','read the next topic','complete the diagram','learn the definitions'])[1 + cs.k % 4],
         'Topic: ' || coalesce(t.title, 'current chapter') || '.',
         (SELECT min(d) FROM _cal WHERE working AND d > v_today + cs.k % 3), cs.tid,
         least(v_now, (l.date + time '14:00') AT TIME ZONE c_tz), least(v_now, (l.date + time '14:00') AT TIME ZONE c_tz)
  FROM _cs cs
  JOIN LATERAL (SELECT ll.id, ll.date FROM lesson_logs ll WHERE ll.class_subject_id = cs.id AND ll.no_lesson_reason IS NULL
                ORDER BY ll.date DESC LIMIT 1) l ON true
  LEFT JOIN LATERAL (SELECT tt.title FROM lesson_log_topics x JOIN _t tt ON tt.topic_id = x.topic_id WHERE x.lesson_log_id = l.id ORDER BY tt.seq DESC LIMIT 1) t ON true
  WHERE cs.mode <> 'nosyllabus' AND cs.k % 2 = 0;

  -- ── 14. Results: exam groups, assessments, marks ─────────────────────────
  CREATE TEMP TABLE _a (id uuid, cs_id uuid, class_id uuid, d date, total numeric, tid uuid, fill text) ON COMMIT DROP;

  FOR r IN SELECT * FROM _c WHERE size > 0 ORDER BY k LOOP
    -- Mid-term (all published)
    INSERT INTO exam_groups (academy_id, class_id, type, title, created_by, created_at, updated_at)
    VALUES (v_academy, r.id, 'midterm', 'Mid-term Examination ' || v_sy, v_owner,
            ((v_d_mid - 10) + time '10:00') AT TIME ZONE c_tz, ((v_d_mid - 10) + time '10:00') AT TIME ZONE c_tz)
    RETURNING id INTO v_grp;
    WITH ins AS (
      INSERT INTO assessments (academy_id, class_subject_id, exam_group_id, type, title, date, total_marks, status, published_at, published_by, created_by, version, created_at, updated_at)
      SELECT v_academy, cs.id, v_grp, 'midterm', 'Mid-term Examination ' || v_sy, v_d_mid, 75, 'published',
             least(v_now, ((v_d_mid + 4) + time '16:00') AT TIME ZONE c_tz),
             CASE WHEN cs.tid = u_kamran THEN v_owner ELSE cs.tid END, v_owner, 2,
             ((v_d_mid - 10) + time '10:00') AT TIME ZONE c_tz, least(v_now, ((v_d_mid + 4) + time '16:00') AT TIME ZONE c_tz)
      FROM _cs cs WHERE cs.ck = r.k
      RETURNING id, class_subject_id, date, total_marks, published_by)
    INSERT INTO _a SELECT id, class_subject_id, r.id, date, total_marks, published_by, 'full' FROM ins;

    -- Monthly test (published; exceptions below)
    INSERT INTO exam_groups (academy_id, class_id, type, title, created_by, created_at, updated_at)
    VALUES (v_academy, r.id, 'monthly', 'Monthly Test — ' || to_char(v_d_mon, 'FMMonth YYYY'), u_bilal,
            ((v_d_mon - 6) + time '10:00') AT TIME ZONE c_tz, ((v_d_mon - 6) + time '10:00') AT TIME ZONE c_tz)
    RETURNING id INTO v_grp;
    WITH ins AS (
      INSERT INTO assessments (academy_id, class_subject_id, exam_group_id, type, title, date, total_marks, status, published_at, published_by, created_by, version, created_at, updated_at)
      SELECT v_academy, cs.id, v_grp, 'monthly', 'Monthly Test — ' || to_char(v_d_mon, 'FMMonth YYYY'), v_d_mon, 50, 'published',
             least(v_now, ((v_d_mon + 3) + time '15:00') AT TIME ZONE c_tz),
             CASE WHEN cs.tid = u_kamran THEN v_owner ELSE cs.tid END, u_bilal, 2,
             ((v_d_mon - 6) + time '10:00') AT TIME ZONE c_tz, least(v_now, ((v_d_mon + 3) + time '15:00') AT TIME ZONE c_tz)
      FROM _cs cs WHERE cs.ck = r.k
      RETURNING id, class_subject_id, date, total_marks, published_by)
    INSERT INTO _a SELECT id, class_subject_id, r.id, date, total_marks, published_by, 'full' FROM ins;
  END LOOP;

  -- Weekly tests: 2 published per subject; some have a 3rd still in draft (partly marked); a few upcoming quizzes
  WITH ins AS (
    INSERT INTO assessments (academy_id, class_subject_id, type, title, date, total_marks, chapter_ids, status, published_at, published_by, created_by, version, created_at, updated_at)
    SELECT v_academy, cs.id, w.typ::assessment_type, w.title, w.d, w.total,
           coalesce((SELECT array_agg(DISTINCT t.chapter_id) FROM _t t JOIN topic_progress tp ON tp.class_subject_id = cs.id AND tp.topic_id = t.topic_id
                     WHERE t.cs_id = cs.id AND tp.completed_on BETWEEN w.d - 14 AND w.d), '{}'),
           w.st::assessment_status,
           CASE WHEN w.st = 'published' THEN least(v_now, ((w.d + 2) + time '14:00') AT TIME ZONE c_tz) END,
           CASE WHEN w.st = 'published' THEN cs.tid END,
           cs.tid, CASE WHEN w.st = 'published' THEN 2 ELSE 1 END,
           ((w.d - 3) + time '13:00') AT TIME ZONE c_tz, least(v_now, ((w.d + 2) + time '14:00') AT TIME ZONE c_tz)
    FROM _cs cs
    JOIN (VALUES ('weekly', 'Weekly Test 1', v_d_w1, 25, 'published', 0),
                 ('weekly', 'Weekly Test 2', v_d_w2, 25, 'published', 0),
                 ('weekly', 'Weekly Test 3', v_d_w3, 25, 'draft', 3),
                 ('other',  'Surprise Quiz', v_d_fut, 10, 'draft', 7)) w(typ, title, d, total, st, every)
      ON CASE WHEN w.every = 0 THEN true ELSE cs.k % w.every = 1 END
    WHERE cs.mode <> 'nosyllabus' AND w.d >= v_ys
    RETURNING id, class_subject_id, date, total_marks, created_by, status, title)
  INSERT INTO _a
  SELECT ins.id, ins.class_subject_id, cs.class_id, ins.date, ins.total_marks, ins.created_by,
         CASE WHEN ins.status = 'published' THEN 'full' WHEN ins.title = 'Weekly Test 3' THEN 'partial' ELSE 'none' END
  FROM ins JOIN _cs cs ON cs.id = ins.class_subject_id;

  -- Marks: enrolled on the test date, not exempt; ~5% absent; half-marks allowed
  INSERT INTO marks (assessment_id, student_id, value, is_absent, updated_by, created_at, updated_at)
  SELECT q.aid, q.sid,
         CASE WHEN q.r1 < 0.05 THEN NULL
              ELSE least(q.total, round(q.total * least(1.0, greatest(0.0, q.ability + (q.r2 - 0.5) * 0.3)) * 2) / 2) END,
         q.r1 < 0.05, q.tid,
         least(v_now, ((q.d + 1) + time '18:00') AT TIME ZONE c_tz), least(v_now, ((q.d + 1) + time '18:00') AT TIME ZONE c_tz)
  FROM (
    SELECT a.id AS aid, e.student_id AS sid, a.total, a.tid, a.d, a.fill, st.ability,
           random() AS r1, random()::numeric AS r2, random() AS r3
    FROM _a a
    JOIN enrollments e ON e.class_id = a.class_id AND e.from_date <= a.d AND (e.to_date IS NULL OR e.to_date >= a.d)
    JOIN _st st ON st.id = e.student_id
    WHERE a.fill <> 'none'
      AND NOT EXISTS (SELECT 1 FROM student_subject_exclusions x WHERE x.enrollment_id = e.id AND x.class_subject_id = a.cs_id)
    OFFSET 0
  ) q
  WHERE q.fill = 'full' OR q.r3 < 0.6;

  -- Exceptions on the monthly test
  UPDATE assessments a SET status = 'unlocked', unlock_reason = 'Roll 5 marks entered as 3 instead of 33', version = 3
  FROM _cs cs WHERE cs.id = a.class_subject_id AND cs.ck = 'g10' AND cs.sname = 'Biology' AND a.type = 'monthly';
  UPDATE assessments a SET correction_requested_at = least(v_now, ((v_d_mon + 6) + time '12:00') AT TIME ZONE c_tz),
         correction_request_note = 'Two answer sheets were swapped — roll 3 and roll 4.'
  FROM _cs cs WHERE cs.id = a.class_subject_id AND cs.ck = 'g9b' AND cs.sname = 'Chemistry' AND a.type = 'monthly';
  UPDATE assessments a SET status = 'draft', published_at = NULL, published_by = NULL, version = 1
  FROM _cs cs WHERE cs.id = a.class_subject_id AND cs.ck = 'fsc' AND cs.sname = 'English' AND a.type = 'monthly';

  -- ── 15. Announcements ─────────────────────────────────────────────────────
  SELECT name, start_date INTO r FROM holidays WHERE academic_year_id = v_year AND start_date > v_today ORDER BY start_date LIMIT 1;
  WITH ins AS (
    INSERT INTO announcements (academy_id, title, body, audience_type, class_ids, pinned, author_id, published_at, created_at, updated_at)
    SELECT v_academy, x.title, x.body, x.aud::audience_type, x.cids, x.pinned, x.author, x.pub, x.pub, x.pub
    FROM (VALUES
      (coalesce(r.name || ' — academy closed', 'Academy closed for a public holiday'),
       coalesce('The academy will remain closed on ' || to_char(r.start_date, 'FMDay, FMDD FMMonth') || ' for ' || r.name || '. Classes resume on the next working day.',
                'The academy will remain closed for the upcoming public holiday.'),
       'all', '{}'::uuid[], true, v_owner, v_now - interval '2 hours'),
      ('Monthly test results are out',
       'Monthly test results for all classes are now available in the app. Please review them with your child and contact the class teacher with any questions.',
       'parents', '{}'::uuid[], false, v_owner, v_now - interval '26 hours'),
      ('Staff meeting on Saturday',
       'All teachers please join the staff meeting at 1:30 pm on Saturday to review weekly plans and syllabus pace before the final term.',
       'teachers', '{}'::uuid[], false, v_owner, v_now - interval '50 hours'),
      ('Physics practical — bring lab coats',
       'Grade 9 students will have their Physics practical next week. Please make sure your child brings a lab coat and practical notebook.',
       'classes', ARRAY[(SELECT id FROM _c WHERE k = 'g9a'), (SELECT id FROM _c WHERE k = 'g9b')], false, u_bilal, v_now - interval '4 days'),
      ('Evening class timing change',
       'From next Monday, FSc evening classes will start at 4:30 pm instead of 4:00 pm.',
       'classes', ARRAY[(SELECT id FROM _c WHERE k = 'fsc')], false, u_bilal, v_now - interval '6 days'),
      ('Fee submission reminder',
       'Monthly fee is due by the 10th of every month. Please clear any pending dues at the office or via bank transfer.',
       'parents', '{}'::uuid[], false, v_owner, v_now - interval '12 days'),
      ('Welcome to the new academic year',
       'Welcome back! Classes for the new academic year have started. Timetables have been shared with every class.',
       'all', '{}'::uuid[], false, v_owner, (v_ys + time '09:00') AT TIME ZONE c_tz)
    ) x(title, body, aud, cids, pinned, author, pub)
    RETURNING id
  )
  INSERT INTO public._dummy_seed SELECT 'announcements', id FROM ins;

  -- ── 16. Notifications (in-app only; push cancelled so nobody's phone buzzes) ──
  WITH ids AS (
    SELECT
      (SELECT a.id FROM assessments a JOIN _cs cs ON cs.id = a.class_subject_id WHERE cs.ck = 'g9b' AND cs.sname = 'Chemistry' AND a.type = 'monthly') AS a_corr,
      (SELECT a.id FROM assessments a JOIN _cs cs ON cs.id = a.class_subject_id WHERE cs.ck = 'g10' AND cs.sname = 'Biology' AND a.type = 'monthly') AS a_unl,
      (SELECT a.id FROM assessments a JOIN _cs cs ON cs.id = a.class_subject_id WHERE cs.ck = 'g8' AND cs.sname = 'Mathematics' AND a.type = 'monthly') AS a_own,
      (SELECT a.id FROM assessments a JOIN _cs cs ON cs.id = a.class_subject_id WHERE cs.ck = 'g9a' AND cs.sname = 'Physics' AND a.type = 'monthly') AS a_ali,
      (SELECT cs.id FROM _cs cs WHERE cs.ck = 'g8' AND cs.sname = 'Mathematics') AS cs_own,
      (SELECT cs.id FROM _cs cs WHERE cs.ck = 'g9a' AND cs.sname = 'Physics') AS cs_ay,
      (SELECT a.id FROM announcements a JOIN public._dummy_seed ds ON ds.tbl = 'announcements' AND ds.id = a.id WHERE a.pinned LIMIT 1) AS ann,
      to_char(v_d_mon, 'FMMonth YYYY') AS mon,
      to_char(v_prev, 'FMMonth YYYY') AS prevmon,
      to_char(v_month, 'FMMonth YYYY') AS thismon
  ), ins AS (
    INSERT INTO notifications (user_id, role, type, title, body, push_text, link, urgent, read_at, push_cancelled_at, created_at, updated_at)
    SELECT x.u, x.rl::public.role, x.typ, x.title, x.body, x.title, x.link, false,
           CASE WHEN x.is_read THEN v_now - x.ago + interval '1 hour' END, v_now, v_now - x.ago, v_now - x.ago
    FROM ids, LATERAL (VALUES
      -- you, as Owner / Admin / Teacher / Parent
      (v_owner, 'super_admin', 'system.monthly_rows', 'Monthly lists created', 'Fee rows and salary rows for ' || ids.thismon || ' were created automatically.', '/finance', true, interval '30 hours'),
      (v_owner, 'super_admin', 'result.correction_request', 'Correction requested · Chemistry Grade 9 – B', 'Imran Siddiqui asked to correct “Monthly Test — ' || ids.mon || '”: Two answer sheets were swapped — roll 3 and roll 4.', '/results/' || ids.a_corr, false, interval '5 hours'),
      (v_owner, 'admin',       'result.correction_request', 'Correction requested · Chemistry Grade 9 – B', 'Imran Siddiqui asked to correct “Monthly Test — ' || ids.mon || '”: Two answer sheets were swapped — roll 3 and roll 4.', '/results/' || ids.a_corr, false, interval '5 hours'),
      (v_owner, 'teacher',     'plan.comment', 'New comment on your weekly plan', 'Bilal Ahmed: Please include factorisation practice before the test.', '/plans/' || ids.cs_own || '?week=' || (v_ws - 7), false, interval '4 days'),
      (v_owner, 'teacher',     'reminder.weekly_plan', 'Weekly plan due', 'Submit this week''s plan for Mathematics · Grade 8 – A.', '/plans/' || ids.cs_own, true, interval '7 days'),
      (v_owner, 'parent',      'result.published', 'New Mathematics result for Ibrahim', 'Mathematics — Monthly Test — ' || ids.mon || ' is published.', '/results?student=' || s_own1 || '&test=' || ids.a_own, false, interval '12 days'),
      (v_owner, 'parent',      'announcement', coalesce(r.name || ' — academy closed', 'Academy closed for a public holiday'), 'The academy will remain closed for the holiday. Classes resume on the next working day.', '/announcements#a-' || ids.ann, false, interval '2 hours'),
      (v_owner, 'parent',      'homework.posted', 'Mathematics homework', 'Mathematics: new homework for Ibrahim — due soon.', '/homework', false, interval '6 hours'),
      (v_owner, 'parent',      'fee.paid', ids.prevmon || ' fee received', 'Hania''s fee for ' || ids.prevmon || ' is marked Paid.', '/fees', true, interval '20 days'),
      (v_owner, 'parent',      'fee.reminder', 'Fee reminder', ids.thismon || ' fee for your children is still unpaid.', '/fees', false, interval '1 day'),
      -- demo users
      (u_raza,   'parent',  'result.published', 'New Physics result for Ali', 'Physics — Monthly Test — ' || ids.mon || ' is published.', '/results?student=' || s_ali || '&test=' || ids.a_ali, false, interval '12 days'),
      (u_raza,   'parent',  'fee.paid', ids.prevmon || ' fee received', 'Sara Raza''s fee for ' || ids.prevmon || ' is marked Paid.', '/fees', true, interval '25 days'),
      (u_raza,   'parent',  'homework.posted', 'Physics homework', 'Physics: new homework for Ali — due soon.', '/homework', false, interval '5 hours'),
      (u_ayesha, 'teacher', 'plan.comment', 'New comment on your weekly plan', 'Owner: Good pace. Please add a short revision quiz before the monthly test.', '/plans/' || ids.cs_ay || '?week=' || (v_ws - 7), false, interval '4 days'),
      (u_ayesha, 'teacher', 'salary.paid', 'Salary paid', 'Your ' || ids.prevmon || ' salary has been marked paid.', '/my-salary', true, interval '1 day'),
      (u_sadia,  'teacher', 'result.unlocked', 'Biology “Monthly Test — ' || ids.mon || '” unlocked', 'Unlocked for correction: Roll 5 marks entered as 3 instead of 33', '/results/' || ids.a_unl, false, interval '3 days'),
      (u_sadia,  'teacher', 'reminder.lesson_log', 'Lesson log missing', 'You haven''t logged Urdu · Grade 9 – A for several days.', '/progress', false, interval '1 day'),
      (u_bilal,  'admin',   'result.correction_request', 'Correction requested · Chemistry Grade 9 – B', 'Imran Siddiqui asked to correct “Monthly Test — ' || ids.mon || '”.', '/results/' || ids.a_corr, false, interval '5 hours'),
      (u_usman,  'teacher', 'salary.paid', 'Salary paid', 'Your ' || ids.thismon || ' salary has been marked paid.', '/my-salary', false, interval '2 hours')
    ) x(u, rl, typ, title, body, link, is_read, ago)
    RETURNING id
  )
  INSERT INTO public._dummy_seed SELECT 'notifications', id FROM ins;

  -- ── 17. Activity log (append-only audit trail) ──────────────────────────
  WITH ins AS (
    INSERT INTO activity_log (academy_id, actor_id, actor_role, action, entity_type, entity_id, summary, before, after, reason, sensitivity, at)
    SELECT v_academy, x.actor, x.rl::public.role, x.act, x.et, x.eid, x.summ, x.bef, x.aft, x.rsn, x.sens::sensitivity, least(v_now, x.happened)
    FROM (VALUES
      (v_owner, 'super_admin', 'class.create', 'class', (SELECT id FROM _c WHERE k = 'g9a'), 'Created class Grade 9 – A', NULL::jsonb, NULL::jsonb, NULL, 'normal', ((v_ys - 7) + time '10:00') AT TIME ZONE c_tz),
      (v_owner, 'super_admin', 'fee.class_set', 'class', (SELECT id FROM _c WHERE k = 'fsc'), 'Set FSc Pre-Medical – Evening monthly fee to Rs 8,000', '{"monthlyFee":7500}'::jsonb, '{"monthlyFee":8000}'::jsonb, NULL, 'finance_amount', ((v_ys - 6) + time '12:00') AT TIME ZONE c_tz),
      (v_owner, 'super_admin', 'account.create', 'user', u_ayesha, 'Added teacher Ayesha Khan', NULL, NULL, NULL, 'normal', ((v_ys - 10) + time '11:00') AT TIME ZONE c_tz),
      (v_owner, 'super_admin', 'fee.student_set', 'student', s_sara, 'Set personal fee of Sara Raza to Rs 5,000', NULL, '{"monthlyFee":5000,"note":"Sibling discount"}'::jsonb, NULL, 'finance_amount', ((v_ys - 2) + time '12:00') AT TIME ZONE c_tz),
      (v_owner, 'super_admin', 'class.archive', 'class', (SELECT id FROM _c WHERE k = 'g9c'), 'Archived Grade 9 – C (merged into Grade 9 – B)', NULL, NULL, 'Low strength — merged', 'normal', (v_arch + time '18:00') AT TIME ZONE c_tz),
      (u_bilal, 'admin', 'student.move', 'student', s_mv, 'Moved a student from Grade 9 – B to Grade 9 – A', NULL, NULL, 'Parent request — morning section', 'normal', (v_mv + time '10:30') AT TIME ZONE c_tz),
      (u_bilal, 'admin', 'class_subject.assign_teacher', 'class_subject', (SELECT id FROM _cs WHERE ck = 'g9b' AND sname = 'Chemistry'), 'Assigned Imran Siddiqui to Chemistry · Grade 9 – B', NULL, NULL, NULL, 'normal', (v_switch + time '09:00') AT TIME ZONE c_tz),
      (v_owner, 'super_admin', 'account.update', 'user', u_zubair, 'Deactivated Zubair Hassan', '{"status":"active"}'::jsonb, '{"status":"deactivated"}'::jsonb, 'Resigned', 'normal', (v_switch + time '09:10') AT TIME ZONE c_tz),
      (u_bilal, 'admin', 'student.remove', 'student', s_rem2, 'Removed a student (transferred)', NULL, NULL, 'Moved to a school in Islamabad', 'normal', (v_rm + time '11:00') AT TIME ZONE c_tz),
      (u_bilal, 'admin', 'student.remove', 'student', s_rem1, 'Removed a student (left)', NULL, NULL, 'Family shifted abroad', 'normal', (v_month + time '11:00') AT TIME ZONE c_tz),
      (u_ayesha, 'teacher', 'assessment.publish', 'assessment', NULL::uuid, 'Published Physics “Weekly Test 2”', NULL, NULL, NULL, 'normal', ((v_d_w2 + 2) + time '14:00') AT TIME ZONE c_tz),
      (u_bilal, 'admin', 'exam_group.create', 'exam_group', NULL::uuid, 'Created Monthly Test — ' || to_char(v_d_mon, 'FMMonth YYYY') || ' for all classes', NULL, NULL, NULL, 'normal', ((v_d_mon - 6) + time '10:00') AT TIME ZONE c_tz),
      (v_owner, 'super_admin', 'assessment.unlock', 'assessment', (SELECT a.id FROM assessments a JOIN _cs cs ON cs.id = a.class_subject_id WHERE cs.ck = 'g10' AND cs.sname = 'Biology' AND a.type = 'monthly'), 'Unlocked Biology “Monthly Test”', NULL, NULL, 'Roll 5 marks entered as 3 instead of 33', 'normal', v_now - interval '3 days'),
      (u_imran, 'teacher', 'assessment.correction_request', 'assessment', (SELECT a.id FROM assessments a JOIN _cs cs ON cs.id = a.class_subject_id WHERE cs.ck = 'g9b' AND cs.sname = 'Chemistry' AND a.type = 'monthly'), 'Requested correction for “Monthly Test”', NULL, NULL, 'Two answer sheets were swapped — roll 3 and roll 4.', 'normal', ((v_d_mon + 6) + time '12:00') AT TIME ZONE c_tz),
      (u_bilal, 'admin', 'fee_row.mark_paid', 'fee_row', NULL::uuid, 'Marked paid: Ali Raza, ' || to_char(v_prev, 'FMMonth YYYY'), '{"status":"unpaid"}'::jsonb, '{"status":"paid"}'::jsonb, NULL, 'normal', ((v_prev + 5) + time '10:00') AT TIME ZONE c_tz),
      (v_owner, 'super_admin', 'fee_row.waive', 'fee_row', NULL::uuid, 'Waived ' || to_char(v_prev, 'FMMonth YYYY') || ' fee (hardship)', '{"status":"unpaid"}'::jsonb, '{"status":"waived"}'::jsonb, 'Hardship — father hospitalised', 'finance_amount', ((v_prev + 6) + time '13:00') AT TIME ZONE c_tz),
      (v_owner, 'super_admin', 'salary.set', 'user', u_ayesha, 'Set salary of Ayesha Khan from ' || to_char(v_prev, 'FMMonth YYYY'), '{"monthlySalary":55000}'::jsonb, '{"monthlySalary":60000}'::jsonb, NULL, 'salary', ((v_prev - 5) + time '12:00') AT TIME ZONE c_tz),
      (v_owner, 'super_admin', 'salary.mark_paid', 'salary_row', NULL::uuid, 'Paid ' || to_char(v_prev, 'FMMonth YYYY') || ' salaries', NULL, NULL, NULL, 'salary', (v_month + time '17:00') AT TIME ZONE c_tz),
      (v_owner, 'super_admin', 'fee.generate', 'fee_month', NULL::uuid, 'Created ' || to_char(v_month, 'FMMonth YYYY') || ' fee list', NULL, NULL, NULL, 'normal', (v_month + time '00:05') AT TIME ZONE c_tz),
      (u_fatima, 'teacher', 'weekly_plan.submit', 'weekly_plan', NULL::uuid, 'Submitted weekly plan for English · Grade 10 – A', NULL, NULL, NULL, 'normal', ((v_ws - 2) + time '17:30') AT TIME ZONE c_tz),
      (u_sadia, 'teacher', 'syllabus.save', 'class_subject', (SELECT id FROM _cs WHERE ck = 'g10' AND sname = 'Biology'), 'Updated syllabus for Biology · Grade 10 – A', NULL, NULL, NULL, 'normal', ((v_ys + 3) + time '15:00') AT TIME ZONE c_tz),
      (v_owner, 'super_admin', 'announcement.create', 'announcement', NULL::uuid, 'Posted announcement to all', NULL, NULL, NULL, 'normal', v_now - interval '2 hours')
    ) x(actor, rl, act, et, eid, summ, bef, aft, rsn, sens, happened)
    RETURNING id
  )
  INSERT INTO public._dummy_seed SELECT 'activity_log', id FROM ins;

  RAISE NOTICE 'Dummy data loaded: % students, % users, % fee rows, % marks.',
    (SELECT count(*) FROM _st), (SELECT count(*) FROM public._dummy_seed WHERE tbl = 'users'),
    (SELECT count(*) FROM fee_rows WHERE student_id IN (SELECT id FROM _st)),
    (SELECT count(*) FROM marks WHERE student_id IN (SELECT id FROM _st));
END
$seed$;

-- ── Result: every test login (password Campusly#2026 where "ready") ─────────
SELECT u.name,
       '0' || substr(u.phone, 4, 3) || ' ' || substr(u.phone, 7) AS login_phone,
       string_agg(ra.role::text, ', ' ORDER BY ra.role) AS roles,
       CASE WHEN u.status = 'deactivated' THEN 'deactivated'
            WHEN u.password_hash IS NULL THEN 'needs setup link'
            ELSE 'ready' END AS account,
       (SELECT string_agg(s.name, ', ' ORDER BY s.name) FROM parent_links pl JOIN students s ON s.id = pl.student_id
        WHERE pl.parent_user_id = u.id) AS children
FROM users u
JOIN role_assignments ra ON ra.user_id = u.id
WHERE u.id IN (SELECT id FROM public._dummy_seed WHERE tbl = 'users')
GROUP BY u.id
ORDER BY min(ra.role), u.phone;
