'use strict';

/**
 * Remove the two confirmed legacy user rows that contain a DingTalk user id
 * without a DingTalk corp id.  The authentication schema migration adds a
 * pair constraint, so this migration must run immediately before it.
 *
 * This migration is deliberately strict: it deletes only the two rows found
 * in the production snapshot.  If the live data differs, it aborts instead of
 * treating a newly-created invalid row as the same historical data.
 */
module.exports = {
  async up(queryInterface, Sequelize) {
    const { sequelize } = queryInterface;
    const [columns] = await sequelize.query(
      `SELECT column_name AS column_name
         FROM information_schema.columns
        WHERE table_schema = DATABASE()
          AND table_name = 'users'
          AND column_name IN ('id', 'dingtalk_corp_id', 'dingtalk_userid')`
    );
    const availableColumns = new Set(columns.map((column) => column.column_name));
    for (const column of ['id', 'dingtalk_corp_id', 'dingtalk_userid']) {
      if (!availableColumns.has(column)) {
        throw new Error(`Invalid DingTalk user cleanup requires users.${column}`);
      }
    }

    await sequelize.query(`
      CREATE TABLE IF NOT EXISTS account_data_cleanup_runs (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        migration_name VARCHAR(128) NOT NULL,
        deleted_count INT UNSIGNED NOT NULL DEFAULT 0,
        executed_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        UNIQUE KEY uk_account_data_cleanup_migration (migration_name)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    const migrationName = '20261106105000-delete-invalid-dingtalk-users';
    const [alreadyRun] = await sequelize.query(
      'SELECT id FROM account_data_cleanup_runs WHERE migration_name = :migrationName LIMIT 1',
      { replacements: { migrationName }, type: Sequelize.QueryTypes.SELECT }
    );
    if (alreadyRun) return;

    const [rows] = await sequelize.query(
      `SELECT id
         FROM users
        WHERE dingtalk_corp_id IS NULL
          AND dingtalk_userid IS NOT NULL
        ORDER BY id`
    );
    const actualIds = rows.map((row) => Number(row.id));
    if (actualIds.length === 0) return;
    const expectedIds = [57, 58];
    if (actualIds.length !== expectedIds.length || actualIds.some((id, index) => id !== expectedIds[index])) {
      throw new Error(
        `Invalid DingTalk user cleanup expected exactly ${expectedIds.length} confirmed rows; found ${actualIds.length}. ` +
        'Review the production data before creating a new cleanup migration.'
      );
    }

    const transaction = await sequelize.transaction();
    try {
      const [result] = await sequelize.query(
        `DELETE FROM users
          WHERE id IN (:ids)
            AND dingtalk_corp_id IS NULL
            AND dingtalk_userid IS NOT NULL`,
        { replacements: { ids: expectedIds }, transaction }
      );
      if (Number(result.affectedRows || 0) !== expectedIds.length) {
        throw new Error(`Invalid DingTalk user cleanup deleted ${result.affectedRows || 0} rows instead of ${expectedIds.length}`);
      }

      await sequelize.query(
        `INSERT INTO account_data_cleanup_runs (migration_name, deleted_count)
         VALUES (:migrationName, :deletedCount)`,
        { replacements: { migrationName, deletedCount: expectedIds.length }, transaction }
      );
      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down() {
    throw new Error('Invalid DingTalk user cleanup is destructive and forward-only; restore a backup to undo it.');
  }
};
