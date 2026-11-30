-- ============================================================================
-- KMS Campusly · Remove the dummy data created by dummy-data.sql
-- ============================================================================
-- Deletes exactly what dummy-data.sql created (tracked in public._dummy_seed),
-- plus anything you created *inside* the demo classes or *as* a demo user while
-- testing. Your real classes, students and accounts stay. One transaction.
--
-- Notes
-- • The activity log is append-only (trigger from migration 0002). This script
--   disables that trigger for a moment to remove demo entries and entries made
--   by demo users, then turns it back on.
-- • Real records that point at a demo user (e.g. a real fee row a demo admin
--   marked paid) are kept and re-pointed to the Owner or cleared.
-- • Registration counters are not rewound (numbering is gap-tolerant).
-- ============================================================================

DO $clean$
DECLARE
  v_owner uuid;
  v_bad   text;
BEGIN
  IF to_regclass('public._dummy_seed') IS NULL THEN
    RAISE NOTICE 'No dummy data found — nothing to clean.';
    RETURN;
  END IF;

  CREATE TEMP TABLE _du ON COMMIT DROP AS SELECT id FROM public._dummy_seed WHERE tbl = 'users';
  CREATE TEMP TABLE _ds ON COMMIT DROP AS SELECT id FROM public._dummy_seed WHERE tbl = 'students';
  CREATE TEMP TABLE _dc ON COMMIT DROP AS SELECT id FROM public._dummy_seed WHERE tbl = 'classes';
  CREATE TEMP TABLE _dcs ON COMMIT DROP AS SELECT id FROM class_subjects WHERE class_id IN (SELECT id FROM _dc);

  SELECT u.id INTO v_owner
  FROM users u JOIN role_assignments ra ON ra.user_id = u.id AND ra.role = 'super_admin' AND ra.active
  WHERE u.id NOT IN (SELECT id FROM _du) ORDER BY u.created_at LIMIT 1;
  IF v_owner IS NULL THEN RAISE EXCEPTION 'No real Owner account found — refusing to clean.'; END IF;

  -- A real student enrolled in a demo class would lose that history: stop and say who.
  SELECT string_agg(DISTINCT s.name, ', ') INTO v_bad
  FROM enrollments e JOIN students s ON s.id = e.student_id
  WHERE e.class_id IN (SELECT id FROM _dc) AND e.student_id NOT IN (SELECT id FROM _ds);
  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'These real students are (or were) enrolled in a demo class: %. Move them to a real class first.', v_bad;
  END IF;

  -- 1. Activity log entries (append-only guard lifted briefly)
  ALTER TABLE activity_log DISABLE TRIGGER activity_log_append_only;
  DELETE FROM activity_log
  WHERE id IN (SELECT id FROM public._dummy_seed WHERE tbl = 'activity_log')
     OR actor_id IN (SELECT id FROM _du);
  ALTER TABLE activity_log ENABLE TRIGGER activity_log_append_only;

  -- 2. Teaching data in demo classes
  DELETE FROM assessments WHERE class_subject_id IN (SELECT id FROM _dcs);        -- marks cascade
  DELETE FROM exam_groups WHERE class_id IN (SELECT id FROM _dc);
  DELETE FROM homework WHERE class_subject_id IN (SELECT id FROM _dcs);
  DELETE FROM weekly_plans WHERE class_subject_id IN (SELECT id FROM _dcs);       -- plan topics + comments cascade
  DELETE FROM lesson_logs WHERE class_subject_id IN (SELECT id FROM _dcs);        -- logged topics cascade
  DELETE FROM student_subject_exclusions WHERE class_subject_id IN (SELECT id FROM _dcs);
  DELETE FROM topic_progress WHERE class_subject_id IN (SELECT id FROM _dcs);
  DELETE FROM books WHERE class_subject_id IN (SELECT id FROM _dcs);              -- chapters + topics cascade
  DELETE FROM class_subject_teachers WHERE class_subject_id IN (SELECT id FROM _dcs);
  DELETE FROM class_subjects WHERE id IN (SELECT id FROM _dcs);

  -- 3. Students (enrollments, parent links, marks, fee rows, personal fees cascade)
  DELETE FROM fee_rows WHERE class_id IN (SELECT id FROM _dc) OR student_id IN (SELECT id FROM _ds);
  DELETE FROM enrollments WHERE class_id IN (SELECT id FROM _dc);
  DELETE FROM students WHERE id IN (SELECT id FROM _ds);

  -- 4. Demo classes
  DELETE FROM attendance_days WHERE class_id IN (SELECT id FROM _dc);
  DELETE FROM class_fees WHERE class_id IN (SELECT id FROM _dc);
  DELETE FROM classes WHERE id IN (SELECT id FROM _dc);

  -- 5. Subjects the seed created, if nothing uses them any more
  DELETE FROM subjects s
  WHERE s.id IN (SELECT id FROM public._dummy_seed WHERE tbl = 'subjects')
    AND NOT EXISTS (SELECT 1 FROM class_subjects cs WHERE cs.subject_id = s.id);

  -- 6. Announcements, holidays, notifications the seed created
  DELETE FROM announcements
  WHERE id IN (SELECT id FROM public._dummy_seed WHERE tbl = 'announcements') OR author_id IN (SELECT id FROM _du);
  DELETE FROM holidays WHERE id IN (SELECT id FROM public._dummy_seed WHERE tbl = 'holidays');
  DELETE FROM notifications WHERE id IN (SELECT id FROM public._dummy_seed WHERE tbl = 'notifications');

  -- 7. Detach demo accounts from anything real, then delete them
  DELETE FROM salary_rows WHERE user_id IN (SELECT id FROM _du);
  DELETE FROM salary_settings WHERE user_id IN (SELECT id FROM _du);
  DELETE FROM parent_links WHERE parent_user_id IN (SELECT id FROM _du);
  DELETE FROM class_subject_teachers WHERE teacher_id IN (SELECT id FROM _du);
  DELETE FROM plan_comments WHERE author_id IN (SELECT id FROM _du);
  UPDATE salary_rows     SET marked_by = NULL       WHERE marked_by IN (SELECT id FROM _du);
  UPDATE fee_rows        SET marked_by = NULL       WHERE marked_by IN (SELECT id FROM _du);
  UPDATE setup_tokens    SET created_by = NULL      WHERE created_by IN (SELECT id FROM _du);
  UPDATE classes         SET class_teacher_id = NULL WHERE class_teacher_id IN (SELECT id FROM _du);
  UPDATE salary_settings SET set_by = v_owner       WHERE set_by IN (SELECT id FROM _du);
  UPDATE class_fees      SET set_by = v_owner       WHERE set_by IN (SELECT id FROM _du);
  UPDATE student_fees    SET set_by = v_owner       WHERE set_by IN (SELECT id FROM _du);
  UPDATE assessments     SET created_by = v_owner   WHERE created_by IN (SELECT id FROM _du);
  UPDATE assessments     SET published_by = v_owner WHERE published_by IN (SELECT id FROM _du);
  UPDATE marks           SET updated_by = v_owner   WHERE updated_by IN (SELECT id FROM _du);
  UPDATE exam_groups     SET created_by = v_owner   WHERE created_by IN (SELECT id FROM _du);
  UPDATE homework        SET created_by = v_owner   WHERE created_by IN (SELECT id FROM _du);
  UPDATE lesson_logs     SET teacher_id = v_owner   WHERE teacher_id IN (SELECT id FROM _du);
  UPDATE weekly_plans    SET teacher_id = v_owner   WHERE teacher_id IN (SELECT id FROM _du);
  UPDATE attendance_days SET marked_by = v_owner    WHERE marked_by IN (SELECT id FROM _du);
  DELETE FROM users WHERE id IN (SELECT id FROM _du);  -- roles, sessions, push subscriptions, setup tokens, notifications cascade

  DROP TABLE public._dummy_seed;
  RAISE NOTICE 'Dummy data removed.';
END
$clean$;
