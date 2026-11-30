-- Optional (elective) subjects: a class can mark subjects like Biology and
-- Computer as optional. Each student picks one; the choice is stored as
-- exclusions of the other optional subjects (student_subject_exclusions).
-- Compulsory subjects are taken by every student of the class.
ALTER TABLE class_subjects ADD COLUMN IF NOT EXISTS is_optional boolean NOT NULL DEFAULT false;

-- Keep choices already recorded: any subject some student was excluded from
-- is by definition optional in that class.
UPDATE class_subjects SET is_optional = true
WHERE id IN (SELECT DISTINCT class_subject_id FROM student_subject_exclusions);

-- Short grace period after publishing during which marks can still be fixed
-- without an unlock. Set on every publish.
ALTER TABLE assessments ADD COLUMN IF NOT EXISTS editable_until timestamptz;
