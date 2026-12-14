'use strict';

const { readFile } = require('node:fs/promises');
const path = require('node:path');
const { QueryTypes } = require('sequelize');
const { postgresqlSequelize } = require('../../config/postgresql');

const postgresDir = path.resolve(__dirname, '../../../../infrastructure/database/postgresql');
const requiredTables = [
  'agent_event', 'agent_task', 'conversation_containers', 'conversation_instances', 'conversation_messages',
  'surgeries', 'surgery_export_pending', 'kb_documents', 'kb_chunks', 'kb_file_types', 'kb_document_file_types'
];

async function applySql(file, transaction) {
  const sql = await readFile(path.join(postgresDir, file), 'utf8');
  // The migration owns the transaction for both bootstrap and upgrades.
  await postgresqlSequelize.query(sql.replace(/^BEGIN;$/m, '').replace(/COMMIT;\s*$/, ''), { transaction });
}

module.exports = {
  async up() {
    await postgresqlSequelize.transaction(async transaction => {
      await postgresqlSequelize.query("SELECT pg_advisory_xact_lock(hashtext('logtool-postgres-schema'))", { transaction });
      await postgresqlSequelize.query('SET LOCAL search_path TO public', { transaction });
      const tables = await postgresqlSequelize.query(
        "SELECT tablename FROM pg_tables WHERE schemaname = 'public'",
        { transaction, type: QueryTypes.SELECT }
      );
      if (tables.length === 0) {
        await applySql('init.sql', transaction);
      } else {
        const available = new Set(tables.map(row => row.tablename));
        const missing = requiredTables.filter(table => !available.has(table));
        if (missing.length) throw new Error(`Cannot adopt incomplete PostgreSQL baseline. Missing tables: ${missing.join(', ')}`);
      }

      await applySql('migrations/20261206110000_surgery_analysis_task_meta.sql', transaction);
      await applySql('migrations/20261206120000_device_master_data_reference_baseline.sql', transaction);
      await postgresqlSequelize.query(`
        CREATE INDEX IF NOT EXISTS idx_surgery_analysis_task_meta_device_ref_status
          ON surgery_analysis_task_meta(device_ref_id, status)
      `, { transaction });
    });
  },

  async down() {
    throw new Error('PostgreSQL schema migration is forward-only.');
  }
};
