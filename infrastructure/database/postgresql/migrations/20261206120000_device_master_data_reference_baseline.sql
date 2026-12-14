-- Device master-data reference baseline for the PostgreSQL surgery database.
-- The canonical device master is maintained in MySQL. These nullable columns
-- allow the application to dual-write the immutable device primary key while
-- legacy rows are repaired; do not make them NOT NULL until the repair report
-- is empty.

BEGIN;

ALTER TABLE surgeries
  ADD COLUMN IF NOT EXISTS device_ref_id BIGINT;

ALTER TABLE surgery_analysis_task_meta
  ADD COLUMN IF NOT EXISTS device_ref_id BIGINT;

CREATE INDEX IF NOT EXISTS idx_surgeries_device_ref_id
  ON surgeries(device_ref_id);

CREATE INDEX IF NOT EXISTS idx_surgery_analysis_task_meta_device_ref_id
  ON surgery_analysis_task_meta(device_ref_id);

CREATE TABLE IF NOT EXISTS device_reference_migration_issues (
  id BIGSERIAL PRIMARY KEY,
  source_table VARCHAR(64) NOT NULL,
  source_pk VARCHAR(128) NOT NULL,
  source_device_id TEXT,
  issue_code VARCHAR(64) NOT NULL,
  details JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uk_device_ref_issue UNIQUE (source_table, source_pk, issue_code)
);

COMMIT;
