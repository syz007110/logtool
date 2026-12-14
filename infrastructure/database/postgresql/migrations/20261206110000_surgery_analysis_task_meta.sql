-- 手术分析任务元数据（每个连续日志分组对应一个独立任务）
CREATE TABLE IF NOT EXISTS surgery_analysis_task_meta (
    id BIGSERIAL PRIMARY KEY,
    queue_job_id VARCHAR(100) NOT NULL UNIQUE,
    request_id VARCHAR(100),
    device_id TEXT NOT NULL,
    source_log_ids INTEGER[] NOT NULL DEFAULT '{}',
    display_surgery_id VARCHAR(80),
    status VARCHAR(32) NOT NULL DEFAULT 'queued',
    error_message TEXT,
    created_by INTEGER,
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
DECLARE
    incompatible_columns text;
BEGIN
    SELECT string_agg(expected.name, ', ' ORDER BY expected.name)
      INTO incompatible_columns
      FROM (VALUES
          ('id', 'int8', 'NO'), ('queue_job_id', 'varchar', 'NO'),
          ('request_id', 'varchar', 'YES'), ('device_id', 'text', 'NO'),
          ('source_log_ids', '_int4', 'NO'), ('display_surgery_id', 'varchar', 'YES'),
          ('status', 'varchar', 'NO'), ('error_message', 'text', 'YES'),
          ('created_by', 'int4', 'YES'), ('started_at', 'timestamptz', 'YES'),
          ('completed_at', 'timestamptz', 'YES'), ('created_at', 'timestamptz', 'NO'),
          ('updated_at', 'timestamptz', 'NO')
      ) AS expected(name, type, nullable)
      LEFT JOIN information_schema.columns AS actual
        ON actual.table_schema = 'public'
       AND actual.table_name = 'surgery_analysis_task_meta'
       AND actual.column_name = expected.name
     WHERE actual.udt_name IS DISTINCT FROM expected.type
        OR actual.is_nullable IS DISTINCT FROM expected.nullable;

    IF incompatible_columns IS NOT NULL THEN
        RAISE EXCEPTION 'Review missing or incompatible surgery_analysis_task_meta columns: %', incompatible_columns;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conrelid = 'surgery_analysis_task_meta'::regclass
           AND contype = 'p' AND pg_get_constraintdef(oid) = 'PRIMARY KEY (id)'
    ) OR NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conrelid = 'surgery_analysis_task_meta'::regclass
           AND contype = 'u' AND pg_get_constraintdef(oid) = 'UNIQUE (queue_job_id)'
    ) THEN
        RAISE EXCEPTION 'Review surgery_analysis_task_meta constraints: expected primary key on id and unique queue_job_id';
    END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_surgery_analysis_task_meta_device_status ON surgery_analysis_task_meta(device_id, status);
CREATE INDEX IF NOT EXISTS idx_surgery_analysis_task_meta_request_id ON surgery_analysis_task_meta(request_id);
CREATE INDEX IF NOT EXISTS idx_surgery_analysis_task_meta_updated_at ON surgery_analysis_task_meta(updated_at DESC);
