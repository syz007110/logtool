'use strict';

const { QueryTypes } = require('sequelize');
const { postgresqlSequelize } = require('../../config/postgresql');

/**
 * Backfill PostgreSQL business rows with the immutable MySQL device primary
 * key.  PostgreSQL cannot create a cross-database foreign key, so this
 * migration resolves against the canonical MySQL devices table and records
 * unresolved/ambiguous rows in PostgreSQL's issue table.
 */
module.exports = {
  async up(queryInterface, Sequelize) {
    const mysql = queryInterface.sequelize;
    const pgTables = await postgresqlSequelize.query(
      `SELECT table_name
         FROM information_schema.tables
        WHERE table_schema = 'public'
          AND table_name IN ('surgeries', 'surgery_analysis_task_meta', 'device_reference_migration_issues')`,
      { type: QueryTypes.SELECT }
    );
    const availableTables = new Set(pgTables.map((row) => row.table_name));
    for (const table of ['surgeries', 'surgery_analysis_task_meta', 'device_reference_migration_issues']) {
      if (!availableTables.has(table)) {
        throw new Error(`PostgreSQL device-reference backfill requires table ${table}`);
      }
    }

    const pgRows = await postgresqlSequelize.query(`
      SELECT 'surgeries' AS source_table, id::text AS source_pk, device_id
        FROM surgeries
       WHERE device_ref_id IS NULL
         AND device_id IS NOT NULL
         AND BTRIM(device_id) <> ''
      UNION ALL
      SELECT 'surgery_analysis_task_meta' AS source_table, id::text AS source_pk, device_id
        FROM surgery_analysis_task_meta
       WHERE device_ref_id IS NULL
         AND device_id IS NOT NULL
         AND BTRIM(device_id) <> ''
    `, { type: QueryTypes.SELECT });
    if (pgRows.length === 0) return;

    const deviceNumbers = [...new Set(pgRows.map((row) => String(row.device_id).trim()))];
    const devices = await mysql.query(
      'SELECT id, device_id FROM devices WHERE device_id IN (:deviceNumbers)',
      { replacements: { deviceNumbers }, type: QueryTypes.SELECT }
    );
    const candidates = new Map();
    for (const device of devices) {
      const key = String(device.device_id).trim();
      const list = candidates.get(key) || [];
      list.push(Number(device.id));
      candidates.set(key, list);
    }

    const transaction = await postgresqlSequelize.transaction();
    try {
      for (const row of pgRows) {
        const key = String(row.device_id).trim();
        const matches = candidates.get(key) || [];
        if (matches.length === 1) {
          await postgresqlSequelize.query(
            `UPDATE "${row.source_table}"
                SET device_ref_id = :deviceRefId
              WHERE id = :sourcePk
                AND device_ref_id IS NULL`,
            { replacements: { deviceRefId: matches[0], sourcePk: row.source_pk }, transaction }
          );
          continue;
        }

        const issueCode = matches.length === 0 ? 'DEVICE_ID_NOT_FOUND' : 'DEVICE_ID_AMBIGUOUS';
        await postgresqlSequelize.query(
          `INSERT INTO device_reference_migration_issues
             (source_table, source_pk, source_device_id, issue_code, details)
           VALUES (:sourceTable, :sourcePk, :sourceDeviceId, :issueCode, :details::jsonb)
           ON CONFLICT (source_table, source_pk, issue_code) DO NOTHING`,
          {
            replacements: {
              sourceTable: row.source_table,
              sourcePk: row.source_pk,
              sourceDeviceId: key,
              issueCode,
              details: JSON.stringify({ message: 'Legacy device_id could not be uniquely resolved' })
            },
            transaction
          }
        );
      }
      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down() {
    throw new Error('PostgreSQL device-reference backfill is forward-only; repair rows with a new migration.');
  }
};
