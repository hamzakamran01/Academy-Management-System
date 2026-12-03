-- Published marks stay editable for good (no 20-minute window, no unlock
-- needed). When a mark changes after publishing, `amended_at` records when,
-- so only that student's parents see "Updated" on the result.
ALTER TABLE marks ADD COLUMN IF NOT EXISTS amended_at timestamptz;

-- `assessments.editable_until` is no longer read; it is kept so older
-- deployments stay compatible during a rollout.
