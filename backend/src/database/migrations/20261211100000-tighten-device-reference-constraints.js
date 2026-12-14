'use strict';

/**
 * Finalizes the internal device identity migration for MySQL business tables.
 *
 * This migration is intentionally fail-closed: it never guesses an owner and
 * never deletes data. If any unresolved row remains, the migration stops and
 * the repair/allowlist migrations must be completed first.
 */
module.exports = {
  async up(queryInterface, Sequelize) {
    const { sequelize } = queryInterface;
    const tables = ['logs', 'motion_data_files', 'feedbacks'];
    for (const table of tables) {
      const [tableRows] = await sequelize.query(
        `SELECT COUNT(*) AS count FROM information_schema.tables
         WHERE table_schema = DATABASE() AND table_name = :table`,
        { replacements: { table }, type: Sequelize.QueryTypes.SELECT }
      );
      if (!Number(tableRows.count)) throw new Error(`Device reference constraint migration requires table ${table}`);

      const columns = await queryInterface.describeTable(table);
      if (!columns.device_ref_id) throw new Error(`${table}.device_ref_id is missing; run the reference baseline first`);

      const [nullRows] = await sequelize.query(
        `SELECT COUNT(*) AS count FROM \`${table}\` WHERE device_ref_id IS NULL`,
        { type: Sequelize.QueryTypes.SELECT }
      );
      if (Number(nullRows.count)) throw new Error(`${table} still contains ${nullRows.count} unresolved device references`);

      const [orphanRows] = await sequelize.query(
        `SELECT COUNT(*) AS count FROM \`${table}\` source
         LEFT JOIN devices d ON d.id = source.device_ref_id
         WHERE d.id IS NULL`,
        { type: Sequelize.QueryTypes.SELECT }
      );
      if (Number(orphanRows.count)) throw new Error(`${table} contains ${orphanRows.count} invalid device_ref_id values`);

      await sequelize.query(`ALTER TABLE \`${table}\` MODIFY device_ref_id INT NOT NULL`, { type: Sequelize.QueryTypes.RAW });
      const foreignKeys = await queryInterface.getForeignKeyReferencesForTable(table);
      if (!foreignKeys.some(key => key.columnName === 'device_ref_id' && key.referencedTableName === 'devices')) {
        await queryInterface.addConstraint(table, {
          fields: ['device_ref_id'],
          type: 'foreign key',
          name: `fk_${table}_device_ref`,
          references: { table: 'devices', field: 'id' },
          onUpdate: 'RESTRICT',
          onDelete: 'RESTRICT'
        });
      }
    }
  },

  async down() {
    throw new Error('Device reference constraints are forward-only; restore a backup to undo them.');
  }
};
