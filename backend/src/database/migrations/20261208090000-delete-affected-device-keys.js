'use strict';

/**
 * The production snapshot contains historical device-key records that will be
 * replaced by a reviewed import. This migration deliberately removes keys
 * only for the allow-listed devices; devices and all business data remain.
 *
 * The IDs below are a snapshot-bound allowlist. If production data has
 * changed, the migration stops instead of deleting a different row set.
 */
const DEVICE_KEY_ALLOWLIST = Object.freeze({
  44: [555],
  49: [477],
  50: [603, 687, 688, 689, 690, 691, 692, 693, 694],
  56: [592],
  77: [613, 719],
  79: [511, 512],
  90: [489, 736],
  104: [581],
  105: [711],
  113: [678],
  118: [585],
  124: [434],
  127: [58],
  131: [437],
  147: [656],
  157: [430],
  167: [708, 709, 710],
  175: [349],
  210: [394],
  218: [402],
  223: [410],
  242: [432],
  270: [468, 725],
  293: [494],
  310: [514],
  314: [518],
  319: [523],
  329: [539],
  334: [546],
  354: [577],
  378: [612],
  385: [624],
  389: [632],
  392: [635],
  393: [636],
  407: [652],
  410: [657, 722, 723, 724],
  414: [661],
  422: [672],
  426: [679],
  427: [680],
  432: [682, 683, 684, 685, 686],
  433: [695, 696, 697, 698, 699, 700, 701],
  436: [702, 703, 716],
  452: [728, 729],
  474: [730]
});

const MIGRATION_NAME = '20261208090000-delete-affected-device-keys';

module.exports = {
  async up(queryInterface, Sequelize) {
    const { sequelize } = queryInterface;
    const expectedDeviceIds = Object.keys(DEVICE_KEY_ALLOWLIST).map(Number);
    const expectedKeyIds = Object.values(DEVICE_KEY_ALLOWLIST).flat();
    if (expectedDeviceIds.length !== 46 || expectedKeyIds.length !== 76) {
      throw new Error('Affected device-key allowlist was changed unexpectedly');
    }

    await sequelize.query(`CREATE TABLE IF NOT EXISTS device_key_cleanup_runs (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      migration_name VARCHAR(128) NOT NULL,
      devices_targeted INT UNSIGNED NOT NULL,
      keys_expected INT UNSIGNED NOT NULL,
      keys_deleted INT UNSIGNED NOT NULL,
      executed_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      UNIQUE KEY uk_device_key_cleanup_migration (migration_name)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);

    const [alreadyRun] = await sequelize.query(
      'SELECT id FROM device_key_cleanup_runs WHERE migration_name = :migrationName LIMIT 1',
      { replacements: { migrationName: MIGRATION_NAME }, type: Sequelize.QueryTypes.SELECT }
    );
    if (alreadyRun) return;

    await sequelize.transaction(async (transaction) => {
      const rows = await sequelize.query(
        `SELECT id, device_ref_id
           FROM device_keys
          WHERE id IN (:keyIds)
          FOR UPDATE`,
        { replacements: { keyIds: expectedKeyIds }, type: Sequelize.QueryTypes.SELECT, transaction }
      );
      if (rows.length === 0) {
        const [existingKey] = await sequelize.query('SELECT id FROM device_keys LIMIT 1', {
          transaction, type: Sequelize.QueryTypes.SELECT
        });
        if (!existingKey) return;
      }
      if (rows.length !== expectedKeyIds.length) {
        throw new Error(`Affected device-key cleanup expected ${expectedKeyIds.length} rows, found ${rows.length}`);
      }
      const expectedByKey = new Map();
      for (const [deviceId, keyIds] of Object.entries(DEVICE_KEY_ALLOWLIST)) {
        for (const keyId of keyIds) expectedByKey.set(keyId, Number(deviceId));
      }
      for (const row of rows) {
        if (Number(row.device_ref_id) !== expectedByKey.get(Number(row.id))) {
          throw new Error(`Affected device-key cleanup ownership mismatch for key ${row.id}`);
        }
      }

      const [result] = await sequelize.query(
        'DELETE FROM device_keys WHERE id IN (:keyIds)',
        { replacements: { keyIds: expectedKeyIds }, transaction }
      );
      const deleted = Number(result.affectedRows || 0);
      if (deleted !== expectedKeyIds.length) {
        throw new Error(`Affected device-key cleanup deleted ${deleted}, expected ${expectedKeyIds.length}`);
      }
      await sequelize.query(
        `INSERT INTO device_key_cleanup_runs
          (migration_name, devices_targeted, keys_expected, keys_deleted)
         VALUES (:migrationName, :devicesTargeted, :keysExpected, :keysDeleted)`,
        { replacements: { migrationName: MIGRATION_NAME, devicesTargeted: expectedDeviceIds.length, keysExpected: expectedKeyIds.length, keysDeleted: deleted }, transaction }
      );
    });
  },

  async down() {
    throw new Error('Affected device-key cleanup is forward-only; restore the production snapshot to recover deleted keys.');
  }
};
