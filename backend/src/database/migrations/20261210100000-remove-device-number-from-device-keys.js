'use strict';

module.exports = {
  async up(queryInterface) {
    const columns = await queryInterface.describeTable('device_keys');
    if (!columns.device_id) return;

    const foreignKeys = await queryInterface.getForeignKeyReferencesForTable('device_keys');
    const hasOwnerForeignKey = foreignKeys.some(key => key.columnName === 'device_ref_id'
      && key.referencedTableName === 'devices' && key.referencedColumnName === 'id');
    if (columns.device_ref_id?.allowNull !== false || !hasOwnerForeignKey) {
      throw new Error('Device keys must have a required device_ref_id referencing devices.id before removing device_id.');
    }

    const indexes = await queryInterface.showIndex('device_keys');
    const changes = [
      ...new Set(foreignKeys.filter(key => key.columnName === 'device_id')
        .map(key => `DROP FOREIGN KEY ${queryInterface.quoteIdentifier(key.constraintName)}`)),
      ...indexes.filter(index => index.fields.some(field => field.attribute === 'device_id'))
        .map(index => `DROP INDEX ${queryInterface.quoteIdentifier(index.name)}`),
      'DROP COLUMN device_id'
    ];
    // MySQL otherwise keeps the remaining columns of a composite index on DROP COLUMN.
    await queryInterface.sequelize.query(`ALTER TABLE device_keys ${changes.join(', ')}`);
  },

  async down() {
    throw new Error('Removing the legacy device number from device keys is forward-only.');
  }
};
