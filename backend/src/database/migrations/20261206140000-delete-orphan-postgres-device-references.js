'use strict';

const { QueryTypes } = require('sequelize');
const { postgresqlSequelize } = require('../../config/postgresql');

/**
 * Remove the historical PostgreSQL rows that could not be mapped to a device.
 * The backfill migration is the allow-list: this migration never scans all
 * NULL device_ref_id rows and never deletes a row that was not reported as an
 * unresolved legacy reference by that migration.
 */
module.exports = {
  async up() {
    const requiredTables = ['surgeries', 'surgery_analysis_task_meta', 'device_reference_migration_issues'];
    const tables = await postgresqlSequelize.query(
      `SELECT table_name
         FROM information_schema.tables
        WHERE table_schema = 'public'
          AND table_name IN (:requiredTables)`,
      { replacements: { requiredTables }, type: QueryTypes.SELECT }
    );
    const available = new Set(tables.map((row) => row.table_name));
    for (const table of requiredTables) {
      if (!available.has(table)) throw new Error(`PostgreSQL orphan cleanup requires table ${table}`);
    }

    await postgresqlSequelize.query(`
      CREATE TABLE IF NOT EXISTS device_reference_cleanup_runs (
        id BIGSERIAL PRIMARY KEY,
        migration_name VARCHAR(128) NOT NULL UNIQUE,
        surgeries_deleted INTEGER NOT NULL DEFAULT 0,
        analysis_tasks_deleted INTEGER NOT NULL DEFAULT 0,
        executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    const migrationName = '20261206140000-delete-orphan-postgres-device-references';
    const existingRun = await postgresqlSequelize.query(
      'SELECT id FROM device_reference_cleanup_runs WHERE migration_name = :migrationName LIMIT 1',
      { replacements: { migrationName }, type: QueryTypes.SELECT }
    );
    if (existingRun.length > 0) return;

    const counts = await postgresqlSequelize.query(`
      SELECT source_table, COUNT(*)::int AS count
        FROM device_reference_migration_issues
       WHERE issue_code IN ('DEVICE_ID_NOT_FOUND', 'DEVICE_ID_AMBIGUOUS')
         AND source_table IN ('surgeries', 'surgery_analysis_task_meta')
       GROUP BY source_table
    `, { type: QueryTypes.SELECT });
    if (counts.length === 0) return;
    const countByTable = Object.fromEntries(counts.map((row) => [row.source_table, Number(row.count)]));
    const expected = { surgeries: 2, surgery_analysis_task_meta: 3 };
    for (const [table, expectedCount] of Object.entries(expected)) {
      if ((countByTable[table] || 0) !== expectedCount) {
        throw new Error(
          `PostgreSQL orphan cleanup expected ${expectedCount} issue rows for ${table}, found ${countByTable[table] || 0}`
        );
      }
    }

    const transaction = await postgresqlSequelize.transaction();
    try {
      const [surgeryResult] = await postgresqlSequelize.query(`
        DELETE FROM surgeries surgery
         USING device_reference_migration_issues issue
         WHERE issue.source_table = 'surgeries'
           AND issue.source_pk = surgery.id::text
           AND issue.issue_code IN ('DEVICE_ID_NOT_FOUND', 'DEVICE_ID_AMBIGUOUS')
           AND surgery.device_ref_id IS NULL
        RETURNING surgery.id
      `, { transaction });
      const [taskResult] = await postgresqlSequelize.query(`
        DELETE FROM surgery_analysis_task_meta task
         USING device_reference_migration_issues issue
         WHERE issue.source_table = 'surgery_analysis_task_meta'
           AND issue.source_pk = task.id::text
           AND issue.issue_code IN ('DEVICE_ID_NOT_FOUND', 'DEVICE_ID_AMBIGUOUS')
           AND task.device_ref_id IS NULL
        RETURNING task.id
      `, { transaction });
      const surgeriesDeleted = Array.isArray(surgeryResult) ? surgeryResult.length : Number(surgeryResult?.rowCount || 0);
      const analysisTasksDeleted = Array.isArray(taskResult) ? taskResult.length : Number(taskResult?.rowCount || 0);
      if (surgeriesDeleted !== expected.surgeries || analysisTasksDeleted !== expected.surgery_analysis_task_meta) {
        throw new Error(
          `PostgreSQL orphan cleanup deleted surgeries=${surgeriesDeleted}, analysis_tasks=${analysisTasksDeleted}; ` +
          `expected surgeries=${expected.surgeries}, analysis_tasks=${expected.surgery_analysis_task_meta}`
        );
      }
      await postgresqlSequelize.query(
        `INSERT INTO device_reference_cleanup_runs
          (migration_name, surgeries_deleted, analysis_tasks_deleted)
         VALUES (:migrationName, :surgeriesDeleted, :analysisTasksDeleted)`,
        { replacements: { migrationName, surgeriesDeleted, analysisTasksDeleted }, transaction }
      );
      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down() {
    throw new Error('PostgreSQL orphan cleanup is destructive and forward-only; restore a backup to undo it.');
  }
};
