'use strict';

const devicePermissions = ['device:create', 'device:delete', 'device:read', 'device:update'];

module.exports = {
  async up(queryInterface, Sequelize) {
    const { sequelize } = queryInterface;
    const { name } = await queryInterface.describeTable('permissions');

    await sequelize.transaction(async transaction => {
      for (const code of devicePermissions) {
        const candidates = await sequelize.query(
          `SELECT id, code${name ? ', name' : ''}
             FROM permissions
            WHERE code = :code${name ? ' OR name = :code' : ''}
            FOR UPDATE`,
          { replacements: { code }, transaction, type: Sequelize.QueryTypes.SELECT }
        );
        if (candidates.length !== 1) {
          throw new Error(`Cannot resolve permission "${code}" uniquely. Inspect candidate rows: ${JSON.stringify(candidates)}`);
        }
        const [permission] = candidates;
        if (permission.code === code) continue;
        if (permission.name !== code || permission.code !== null) {
          throw new Error(`Cannot backfill permission "${code}". Inspect conflicting row: ${JSON.stringify(permission)}`);
        }
        const updated = await queryInterface.bulkUpdate(
          'permissions', { code, updated_at: new Date() }, { id: permission.id, code: null }, { transaction }
        );
        if (updated !== 1) throw new Error(`Expected one update for "${code}" at ID ${permission.id}, got ${updated}`);
      }
    });
  },

  async down() {
    throw new Error('Device permission-code backfill is forward-only.');
  }
};
