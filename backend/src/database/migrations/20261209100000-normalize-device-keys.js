'use strict';

const { normalizeMacAddress } = require('../../utils/deviceKeyFormat');

module.exports = {
  async up(queryInterface, Sequelize) {
    const { sequelize } = queryInterface;
    const columns = await queryInterface.describeTable('device_keys');
    await sequelize.query(`CREATE TABLE IF NOT EXISTS device_key_locks (
      key_lock_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY
    ) ENGINE=InnoDB`);
    await sequelize.query(`CREATE TABLE IF NOT EXISTS device_key_migration_issues (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      issue_code VARCHAR(64) NOT NULL,
      record_a_id BIGINT UNSIGNED NOT NULL,
      record_b_id BIGINT UNSIGNED NULL,
      owner_a_id BIGINT UNSIGNED NULL,
      owner_b_id BIGINT UNSIGNED NULL,
      valid_from_a DATETIME NULL,
      valid_to_a DATETIME NULL,
      valid_from_b DATETIME NULL,
      valid_to_b DATETIME NULL,
      details JSON NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uk_device_key_migration_issue (issue_code, record_a_id, record_b_id)
    ) ENGINE=InnoDB`);

    // Legacy data contains two spellings of the Unix epoch caused by timezone
    // conversion. Both represent the documented first-key start time and are
    // normalized to one canonical DATETIME before overlap validation.
    await sequelize.query(`UPDATE device_keys
      SET valid_from_date = '1970-01-01 00:00:00'
      WHERE valid_from_date IN ('1969-12-31 16:00:00', '1970-01-01 00:00:00')`);

    const issueRows = [];
    try {
      await sequelize.transaction(async transaction => {
      await sequelize.query(`UPDATE device_keys k JOIN (
        SELECT device_id, MIN(id) AS id FROM devices GROUP BY device_id HAVING COUNT(*) = 1
      ) d ON d.device_id = k.device_id SET k.device_ref_id = d.id WHERE k.device_ref_id IS NULL`, { transaction });
      const rows = await sequelize.query(`SELECT k.id, d.id AS owner, k.key_value,
          CAST(k.valid_from_date AS CHAR) AS start, CAST(k.valid_to_date AS CHAR) AS end_time
        FROM device_keys k LEFT JOIN devices d ON d.id = k.device_ref_id
        ORDER BY k.valid_from_date, k.id FOR UPDATE`, { type: Sequelize.QueryTypes.SELECT, transaction });
      const byOwner = new Map();
      const byKey = new Map();
      const issues = [];
      function checkInterval(group, identity, row) {
        const previous = group.get(identity);
        if (previous && (!previous.end_time || previous.end_time > row.start)) {
          issues.push(`overlapping records ${previous.id}/${row.id}`);
          issueRows.push({
            issueCode: 'DEVICE_KEY_INTERVAL_OVERLAP',
            recordAId: previous.id,
            recordBId: row.id,
            ownerAId: previous.owner,
            ownerBId: row.owner,
            validFromA: previous.start,
            validToA: previous.end_time,
            validFromB: row.start,
            validToB: row.end_time,
            details: JSON.stringify({ scope: group === byKey ? 'key' : 'device' })
          });
        }
        if (previous && (!previous.end_time || previous.end_time > row.start)) {
          if (!previous.end_time || (row.end_time && previous.end_time >= row.end_time)) return;
        }
        group.set(identity, row);
      }
      for (const row of rows) {
        const key = normalizeMacAddress(row.key_value);
        if (!key || !row.owner || !row.start?.endsWith(':00:00') ||
            (row.end_time && (!row.end_time.endsWith(':00:00') || row.end_time <= row.start))) {
          issues.push(`invalid key, owner or interval on record ${row.id}`);
          issueRows.push({
            issueCode: 'DEVICE_KEY_INVALID',
            recordAId: row.id,
            recordBId: null,
            ownerAId: row.owner || null,
            ownerBId: null,
            validFromA: row.start || null,
            validToA: row.end_time || null,
            validFromB: null,
            validToB: null,
            details: JSON.stringify({ reason: 'invalid key, owner or interval' })
          });
          continue;
        }
        checkInterval(byOwner, row.owner, row);
        checkInterval(byKey, key, row);
      }
      if (issues.length) throw new Error(`Resolve device key history before migrating: ${[...new Set(issues)].join('; ')}`);

      for (const row of rows) {
        const canonical = normalizeMacAddress(row.key_value);
        if (canonical !== row.key_value) {
          await sequelize.query('UPDATE device_keys SET key_value = $1 WHERE id = $2', {
            bind: [canonical, row.id], transaction
          });
        }
      }
      await sequelize.query(`INSERT IGNORE INTO device_key_locks (key_lock_hash)
        SELECT DISTINCT SHA2(key_value, 256) FROM device_keys`, { transaction });
      });
    } catch (error) {
      if (issueRows.length) {
        for (const issue of issueRows) {
          await sequelize.query(`INSERT IGNORE INTO device_key_migration_issues
            (issue_code, record_a_id, record_b_id, owner_a_id, owner_b_id,
             valid_from_a, valid_to_a, valid_from_b, valid_to_b, details)
            VALUES (:issueCode, :recordAId, :recordBId, :ownerAId, :ownerBId,
                    :validFromA, :validToA, :validFromB, :validToB, :details)`,
          { replacements: issue });
        }
      }
      throw error;
    }

    // The generated hash cannot get out of sync with the canonical business value.
    // MySQL commits DDL separately; skip this step if a prior run already applied it.
    if (!columns.key_lock_hash) {
      await sequelize.query(`ALTER TABLE device_keys
        MODIFY device_ref_id INT NOT NULL,
        ADD COLUMN key_lock_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin
          GENERATED ALWAYS AS (SHA2(key_value, 256)) STORED,
        ADD INDEX idx_device_keys_key_interval (key_lock_hash, valid_from_date, valid_to_date),
        ADD INDEX idx_device_keys_owner_interval (device_ref_id, valid_from_date, valid_to_date),
        ADD CONSTRAINT chk_device_keys_format CHECK (REGEXP_LIKE(key_value, '^[0-9A-F]{2}(:[0-9A-F]{2}){5}$', 'c')),
        ADD CONSTRAINT chk_device_keys_interval CHECK (MINUTE(valid_from_date) = 0 AND SECOND(valid_from_date) = 0
          AND (valid_to_date IS NULL OR (valid_to_date > valid_from_date AND MINUTE(valid_to_date) = 0 AND SECOND(valid_to_date) = 0)))`);
    }
    const references = await queryInterface.getForeignKeyReferencesForTable('device_keys');
    if (!references.some(fk => fk.columnName === 'device_ref_id' && fk.referencedTableName === 'devices')) {
      await queryInterface.addConstraint('device_keys', { type: 'foreign key', name: 'fk_device_keys_owner', fields: ['device_ref_id'],
        references: { table: 'devices', field: 'id' }, onDelete: 'RESTRICT', onUpdate: 'RESTRICT' });
    }
    if (columns.decrypt_case_mask) {
      await queryInterface.removeColumn('device_keys', 'decrypt_case_mask');
    }
  },

  async down() {
    throw new Error('Device key normalization is forward-only; restore a backup to undo it.');
  }
};
