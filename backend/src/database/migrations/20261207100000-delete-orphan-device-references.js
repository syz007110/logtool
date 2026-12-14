'use strict';

/**
 * Remove only the orphan rows identified by the device-reference baseline.
 *
 * This is intentionally a separate, forward-only migration.  The baseline
 * migration records unresolved legacy references in
 * device_reference_migration_issues; this migration uses those records as its
 * allow-list instead of deleting every currently-unresolved row.  That keeps
 * a later upload or an operator-created record outside the cleanup scope.
 * Issue rows are retained as the migration evidence; the cleanup run table
 * records the number of rows removed.
 */
module.exports = {
  async up(queryInterface, Sequelize) {
    const { sequelize } = queryInterface;
    const requiredTables = ['devices', 'device_keys', 'logs', 'device_reference_migration_issues'];

    const hasTable = async (table) => {
      const [row] = await sequelize.query(
        `SELECT COUNT(*) AS count
           FROM information_schema.tables
          WHERE table_schema = DATABASE() AND table_name = :table`,
        { replacements: { table }, type: Sequelize.QueryTypes.SELECT }
      );
      return Number(row.count) > 0;
    };
    const hasColumn = async (table, column) => {
      const [row] = await sequelize.query(
        `SELECT COUNT(*) AS count
           FROM information_schema.columns
          WHERE table_schema = DATABASE()
            AND table_name = :table
            AND column_name = :column`,
        { replacements: { table, column }, type: Sequelize.QueryTypes.SELECT }
      );
      return Number(row.count) > 0;
    };

    for (const table of requiredTables) {
      if (!(await hasTable(table))) {
        throw new Error(`Orphan device-reference cleanup requires table ${table}`);
      }
    }
    for (const table of ['device_keys', 'logs']) {
      for (const column of ['id', 'device_id', 'device_ref_id']) {
        if (!(await hasColumn(table, column))) {
          throw new Error(`Orphan device-reference cleanup requires ${table}.${column}`);
        }
      }
    }

    await sequelize.query(`
      CREATE TABLE IF NOT EXISTS device_reference_cleanup_runs (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        migration_name VARCHAR(128) NOT NULL,
        device_keys_deleted INT UNSIGNED NOT NULL DEFAULT 0,
        logs_deleted INT UNSIGNED NOT NULL DEFAULT 0,
        executed_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        UNIQUE KEY uk_device_reference_cleanup_migration (migration_name)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    const migrationName = '20261207100000-delete-orphan-device-references';
    const [alreadyRun] = await sequelize.query(
      `SELECT id
         FROM device_reference_cleanup_runs
        WHERE migration_name = CONVERT(:migrationName USING utf8mb4) COLLATE utf8mb4_unicode_ci
        LIMIT 1`,
      { replacements: { migrationName }, type: Sequelize.QueryTypes.SELECT }
    );
    if (alreadyRun) return;

    const transaction = await sequelize.transaction();
    try {
      const countFor = async (table) => {
        const [row] = await sequelize.query(
          `SELECT COUNT(*) AS count
             FROM ${table} source
             INNER JOIN device_reference_migration_issues issue
             ON issue.source_table = CONVERT(:table USING utf8mb4) COLLATE utf8mb4_unicode_ci
              AND issue.source_pk = CONVERT(CAST(source.id AS CHAR) USING utf8mb4) COLLATE utf8mb4_unicode_ci
              AND issue.issue_code = _utf8mb4'DEVICE_ID_NOT_FOUND' COLLATE utf8mb4_unicode_ci
             LEFT JOIN devices device ON device.device_id = source.device_id COLLATE utf8mb4_unicode_ci
            WHERE source.device_ref_id IS NULL
              AND device.id IS NULL`,
          { replacements: { table }, type: Sequelize.QueryTypes.SELECT, transaction, lock: transaction.LOCK.UPDATE }
        );
        return Number(row.count);
      };

      const deviceKeysToDelete = await countFor('device_keys');
      const logsToDelete = await countFor('logs');

      const deleteFor = async (table) => {
        const [result] = await sequelize.query(
          `DELETE source
             FROM ${table} source
             INNER JOIN device_reference_migration_issues issue
             ON issue.source_table = CONVERT(:table USING utf8mb4) COLLATE utf8mb4_unicode_ci
              AND issue.source_pk = CONVERT(CAST(source.id AS CHAR) USING utf8mb4) COLLATE utf8mb4_unicode_ci
              AND issue.issue_code = _utf8mb4'DEVICE_ID_NOT_FOUND' COLLATE utf8mb4_unicode_ci
             LEFT JOIN devices device ON device.device_id = source.device_id COLLATE utf8mb4_unicode_ci
            WHERE source.device_ref_id IS NULL
              AND device.id IS NULL`,
          { replacements: { table }, transaction }
        );
        return Number(result.affectedRows || 0);
      };

      const deletedDeviceKeys = await deleteFor('device_keys');
      const deletedLogs = await deleteFor('logs');
      if (deletedDeviceKeys !== deviceKeysToDelete || deletedLogs !== logsToDelete) {
        throw new Error(
          `Orphan cleanup count changed during deletion: expected device_keys=${deviceKeysToDelete}, logs=${logsToDelete}; ` +
          `deleted device_keys=${deletedDeviceKeys}, logs=${deletedLogs}`
        );
      }

      await sequelize.query(
        `INSERT INTO device_reference_cleanup_runs
          (migration_name, device_keys_deleted, logs_deleted)
         VALUES (:migrationName, :deviceKeysDeleted, :logsDeleted)`,
        {
          replacements: { migrationName, deviceKeysDeleted: deletedDeviceKeys, logsDeleted: deletedLogs },
          transaction
        }
      );
      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down() {
    throw new Error('Orphan device-reference cleanup is destructive and forward-only; restore a backup to undo it.');
  }
};
