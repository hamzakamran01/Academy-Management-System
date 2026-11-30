-- ============================================================================
-- KMS Campusly · Import students + parent accounts (batch 1: Class 9, 10, 1st Year)
-- ============================================================================
-- Run in the Supabase SQL editor. It does exactly what "Add student" in the app
-- does, for every row below:
--   1. Student row with the next registration no. (CL-26-0001 style)
--   2. Enrollment in the class with the next free roll no.
--   3. Parent account by phone. A phone that already exists is REUSED, so
--      siblings share one parent login (e.g. Sanwwer Hussain → 2 children).
--   4. Parent role + link to the student
--   5. This month's fee row (if "fee row on join" is on in settings)
--   6. Activity log entries ("Added … to …", "Created Parent account …")
--   7. A fresh setup link for every parent who has no password yet
--
-- BEFORE RUNNING — edit the two marked spots:
--   (A) c_app_url  → your real site address, e.g. https://campusly.vercel.app
--   (B) the class names in the data list → must match the class names in the
--       app exactly (case doesn't matter). If a name doesn't match, the script
--       stops, changes nothing, and tells you the class names it found.
--
-- SAFE TO RE-RUN: a student already in that class with the same name and
-- guardian is skipped. Every run gives NEW setup links (older unused ones stop
-- working), so always send the links from the latest run.
--
-- RESULT: the last table lists each parent, their children and setup link.
-- Send each link over WhatsApp. The parent opens it, sets a password, then
-- signs in with their mobile number.
-- ============================================================================

DROP TABLE IF EXISTS pg_temp._import_result;
CREATE TEMP TABLE _import_result (
  parent_name text,
  phone       text,
  children    text,
  status      text,
  setup_link  text,
  expires_at  timestamptz
);

DO $import$
DECLARE
  -- (A) ─────────────────────────────────────────────────────────────────────
  c_app_url constant text := 'https://YOUR-APP-DOMAIN';
  -- ─────────────────────────────────────────────────────────────────────────

  v_academy  uuid;
  v_settings jsonb;
  v_prefix   text;
  v_fee_join boolean;
  v_owner    uuid;
  v_year     uuid;
  v_today    date := (now() AT TIME ZONE 'Asia/Karachi')::date;
  v_month    date := date_trunc('month', (now() AT TIME ZONE 'Asia/Karachi'))::date;

  r          record;
  v_class    uuid;
  v_phone    text;
  v_digits   text;
  v_user     uuid;
  v_created  boolean;
  v_role     record;
  v_student  uuid;
  v_reg_n    int;
  v_reg      text;
  v_roll     text;
  v_fee      int;
  v_raw      text;
  v_added    int := 0;
  v_skipped  int := 0;
  v_parents  uuid[] := '{}';
  v_missing  text;
BEGIN
  -- ── Academy, settings, current year, acting owner ─────────────────────────
  SELECT id, settings INTO v_academy, v_settings FROM academy ORDER BY created_at LIMIT 1;
  IF v_academy IS NULL THEN RAISE EXCEPTION 'No academy found — run the seed first.'; END IF;
  v_prefix   := coalesce(v_settings->>'registrationPrefix', 'CL');
  v_fee_join := coalesce((v_settings->>'feeRowOnJoin')::boolean, true);

  SELECT id INTO v_year FROM academic_years WHERE academy_id = v_academy AND is_current;
  IF v_year IS NULL THEN RAISE EXCEPTION 'No current academic year — set one in the app first.'; END IF;

  SELECT ra.user_id INTO v_owner
    FROM role_assignments ra JOIN users u ON u.id = ra.user_id
   WHERE ra.role = 'super_admin' AND ra.active AND u.academy_id = v_academy
   ORDER BY ra.created_at LIMIT 1;

  -- ── Data ──────────────────────────────────────────────────────────────────
  -- (B) First column = class name exactly as it appears in the app.
  CREATE TEMP TABLE _rows ON COMMIT DROP AS
  SELECT * FROM (VALUES
    --  class name     student                 gender    guardian           relation   phone
    ( 1, 'Class 10',   'Saad Shahid',          'male',   'Shahid Waseem',   'father', '03334450913'),
    ( 2, 'Class 10',   'Muhammad Abdul Manan', 'male',   'Sanwwer Hussain', 'father', '03225957399'),
    ( 3, 'Class 10',   'Abdul Hadi',           'male',   'Muhammad Yasir',  'father', '03218403435'),
    ( 4, 'Class 10',   'Rataj Waheed',         'female', 'Amna Waheed',     'mother', '03181414887'),
    ( 5, 'Class 10',   'Mahnoor Waseem',       'female', 'Bushra',          'mother', '03224270614'),
    ( 6, 'Class 10',   'Naqeeba Azmat',        'female', 'Azmat Hussain',   'father', '03098742742'),

    ( 7, 'Class 9',    'Hilal Raza',           'male',   'Salman Muzaffar', 'father', '03224521426'),
    ( 8, 'Class 9',    'Hafiz Abdul Rehman',   'male',   'Sanwwer Hussain', 'father', '03225957399'),
    ( 9, 'Class 9',    'Rahim',                'male',   'Amin',            'father', '03241129034'),
    (10, 'Class 9',    'Abdullah',             'male',   'Asiya',           'mother', '03314361314'),
    (11, 'Class 9',    'Subhan Khan',          'male',   'Bushra',          'mother', '03219103304'),
    (12, 'Class 9',    'Subhan',               'male',   'Shahid',          'father', '03244894615'),
    (13, 'Class 9',    'Qasim',                'male',   'Ramzan',          'father', '03219408013'),
    (14, 'Class 9',    'Abdul Rafay',          'male',   'Jawad',           'father', '03244991212'),
    (15, 'Class 9',    'Fareed ud Din',        'male',   'Anmol',           'mother', '03450236860'),
    (16, 'Class 9',    'Fiza',                 'female', 'Umar',            'father', '03064639353'),
    (17, 'Class 9',    'Haiqa',                'female', 'Bilal',           'father', '03004781451'),

    (18, '1st Year',   'Abdul Rehman',         'male',   'Tehseen',         'father', '03214464605'),
    (19, '1st Year',   'Abdullah',             'male',   'Tehseen',         'father', '03214464605'),
    (20, '1st Year',   'Rehan',                'male',   'Imran',           'father', '03224939064'),
    (21, '1st Year',   'Taha',                 'male',   'Tahir',           'father', '03067854060'),
    (22, '1st Year',   'Hassan',               'male',   'Wasim',           'father', '03034250407')
  ) AS t(n, class_name, student, gender, guardian, relation, phone);

  -- ── Every class name must exist (non-archived, current year) ──────────────
  SELECT string_agg(DISTINCT '"' || r2.class_name || '"', ', ') INTO v_missing
    FROM _rows r2
   WHERE NOT EXISTS (
     SELECT 1 FROM classes c
      WHERE c.academy_id = v_academy AND c.academic_year_id = v_year AND c.archived_at IS NULL
        AND lower(btrim(c.name)) = lower(btrim(r2.class_name)));
  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION 'Class not found: %. Classes in the current year are: %. Edit the class names in the data list and run again — nothing was changed.',
      v_missing,
      (SELECT coalesce(string_agg('"' || name || '"', ', ' ORDER BY level, name), '(none)')
         FROM classes WHERE academy_id = v_academy AND academic_year_id = v_year AND archived_at IS NULL);
  END IF;

  -- ── Import, row by row, in list order (roll nos follow this order) ────────
  FOR r IN SELECT * FROM _rows ORDER BY n LOOP
    SELECT id INTO v_class FROM classes
     WHERE academy_id = v_academy AND academic_year_id = v_year AND archived_at IS NULL
       AND lower(btrim(name)) = lower(btrim(r.class_name))
     LIMIT 1;

    -- Phone → E.164, same rules as the app (03xx…, 3xx…, 923xx…, +923xx…).
    -- Non-Pakistani numbers are kept as +<digits>.
    v_digits := regexp_replace(r.phone, '[^0-9+]', '', 'g');
    v_phone := CASE
      WHEN v_digits ~ '^\+923[0-9]{9}$'  THEN v_digits
      WHEN v_digits ~ '^00923[0-9]{9}$'  THEN '+' || substr(v_digits, 3)
      WHEN v_digits ~ '^923[0-9]{9}$'    THEN '+' || v_digits
      WHEN v_digits ~ '^03[0-9]{9}$'     THEN '+92' || substr(v_digits, 2)
      WHEN v_digits ~ '^3[0-9]{9}$'      THEN '+92' || v_digits
      WHEN v_digits ~ '^\+[0-9]{8,15}$'  THEN v_digits
      ELSE NULL END;
    IF v_phone IS NULL THEN
      RAISE EXCEPTION 'Row % (%): phone "%" is not valid — nothing was changed.', r.n, r.student, r.phone;
    END IF;

    -- Already imported? (same name + guardian, currently in this class) → skip
    IF EXISTS (
      SELECT 1 FROM students s JOIN enrollments e ON e.student_id = s.id AND e.to_date IS NULL
       WHERE s.academy_id = v_academy AND s.status = 'active' AND e.class_id = v_class
         AND lower(s.name) = lower(r.student) AND lower(s.guardian_name) = lower(r.guardian)
    ) THEN
      v_skipped := v_skipped + 1;
      SELECT id INTO v_user FROM users WHERE phone = v_phone;
      IF v_user IS NOT NULL AND NOT v_user = ANY(v_parents) THEN v_parents := v_parents || v_user; END IF;
      CONTINUE;
    END IF;

    -- 1. Registration no. — same counter the app uses
    INSERT INTO registration_counters (academy_id, year, last_value)
    VALUES (v_academy, extract(year FROM v_today)::int, 1)
    ON CONFLICT (academy_id, year) DO UPDATE SET last_value = registration_counters.last_value + 1
    RETURNING last_value INTO v_reg_n;
    v_reg := v_prefix || '-' || to_char(v_today, 'YY') || '-' || lpad(v_reg_n::text, 4, '0');

    INSERT INTO students (academy_id, registration_no, name, guardian_name, gender, admission_date)
    VALUES (v_academy, v_reg, btrim(r.student), btrim(r.guardian), r.gender::gender, v_today)
    RETURNING id INTO v_student;

    -- 2. Enrollment with the next numeric roll no. in the class
    SELECT (coalesce(max(CASE WHEN roll_no ~ '^[0-9]+$' THEN roll_no::int END), 0) + 1)::text INTO v_roll
      FROM enrollments WHERE class_id = v_class AND to_date IS NULL;
    INSERT INTO enrollments (student_id, class_id, roll_no, from_date)
    VALUES (v_student, v_class, v_roll, v_today);

    -- 3. Parent account — reuse by phone (siblings), else create
    SELECT id INTO v_user FROM users WHERE phone = v_phone;
    v_created := v_user IS NULL;
    IF v_created THEN
      INSERT INTO users (academy_id, phone, name) VALUES (v_academy, v_phone, btrim(r.guardian))
      RETURNING id INTO v_user;
    END IF;

    -- 4. Parent role + link
    SELECT id, active INTO v_role FROM role_assignments WHERE user_id = v_user AND role = 'parent';
    IF v_role.id IS NULL THEN
      INSERT INTO role_assignments (user_id, role) VALUES (v_user, 'parent');
    ELSIF NOT v_role.active THEN
      UPDATE role_assignments SET active = true, updated_at = now() WHERE id = v_role.id;
    END IF;
    IF v_created OR v_role.id IS NULL OR NOT v_role.active THEN
      INSERT INTO activity_log (academy_id, actor_id, actor_role, action, entity_type, entity_id, summary, after)
      VALUES (v_academy, v_owner, 'super_admin', 'account.create', 'user', v_user,
              CASE WHEN v_created THEN 'Created' ELSE 'Added' END || ' Parent account for ' || (SELECT name FROM users WHERE id = v_user),
              jsonb_build_object('role', 'parent', 'phone', v_phone));
    END IF;

    INSERT INTO parent_links (parent_user_id, student_id, relation)
    VALUES (v_user, v_student, r.relation::parent_relation)
    ON CONFLICT (parent_user_id, student_id) DO NOTHING;
    IF NOT v_user = ANY(v_parents) THEN v_parents := v_parents || v_user; END IF;

    -- 5. This month's fee row (personal fee → class fee → 0)
    IF v_fee_join THEN
      SELECT coalesce(
               (SELECT monthly_fee FROM student_fees WHERE student_id = v_student),
               (SELECT monthly_fee FROM class_fees WHERE class_id = v_class),
               0) INTO v_fee;
      INSERT INTO fee_rows (academy_id, student_id, class_id, month, amount)
      VALUES (v_academy, v_student, v_class, v_month, v_fee)
      ON CONFLICT (student_id, month) DO NOTHING;
    END IF;

    -- 6. Activity log
    INSERT INTO activity_log (academy_id, actor_id, actor_role, action, entity_type, entity_id, summary, after)
    VALUES (v_academy, v_owner, 'super_admin', 'student.add', 'student', v_student,
            'Added ' || btrim(r.student) || ' (' || v_reg || ') to ' || (SELECT name FROM classes WHERE id = v_class),
            jsonb_build_object('registrationNo', v_reg, 'classId', v_class, 'rollNo', v_roll));
    v_added := v_added + 1;
  END LOOP;

  -- 7. Setup links for every parent in this batch who has no password yet
  FOR r IN
    SELECT u.id, u.name, u.phone, u.password_hash
      FROM users u WHERE u.id = ANY(v_parents)
     ORDER BY u.name
  LOOP
    v_raw := NULL;
    IF r.password_hash IS NULL THEN
      UPDATE setup_tokens SET used_at = now() WHERE user_id = r.id AND used_at IS NULL;
      -- 32 random bytes, URL-safe base64 — same as the app; only the SHA-256 is stored.
      v_raw := rtrim(translate(encode(gen_random_bytes(32), 'base64'), '+/', '-_'), '=');
      INSERT INTO setup_tokens (user_id, token_hash, expires_at, created_by)
      VALUES (r.id, encode(digest(v_raw, 'sha256'), 'hex'), now() + interval '7 days', v_owner);
    END IF;

    INSERT INTO _import_result
    SELECT r.name,
           CASE WHEN r.phone ~ '^\+923[0-9]{9}$' THEN '0' || substr(r.phone, 4, 3) || ' ' || substr(r.phone, 7) ELSE r.phone END,
           (SELECT string_agg(s.name || ' (' || c.name || ')', ', ' ORDER BY c.level DESC, s.name)
              FROM parent_links pl
              JOIN students s ON s.id = pl.student_id AND s.status = 'active'
              LEFT JOIN enrollments e ON e.student_id = s.id AND e.to_date IS NULL
              LEFT JOIN classes c ON c.id = e.class_id
             WHERE pl.parent_user_id = r.id),
           CASE WHEN r.password_hash IS NOT NULL THEN 'Already has a password — no link needed'
                WHEN r.phone !~ '^\+923[0-9]{9}$' THEN 'NOT a Pakistani number — cannot sign in until changed'
                ELSE 'Send link' END,
           CASE WHEN v_raw IS NOT NULL THEN rtrim(c_app_url, '/') || '/setup/' || v_raw END,
           CASE WHEN v_raw IS NOT NULL THEN now() + interval '7 days' END;
  END LOOP;

  RAISE NOTICE 'Students added: %, skipped (already there): %, parents in this batch: %', v_added, v_skipped, cardinality(v_parents);
END
$import$;

-- ── Result: send each setup_link to that parent ──────────────────────────────
SELECT parent_name, phone, children, status, setup_link, expires_at
  FROM _import_result
 ORDER BY status DESC, parent_name;
