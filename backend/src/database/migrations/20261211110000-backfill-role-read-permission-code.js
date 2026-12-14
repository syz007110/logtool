'use strict';

const code = 'role:read';

module.exports = {
  async up(queryInterface, Sequelize) {
    const { sequelize } = queryInterface;
    const columns = await queryInterface.describeTable('permissions');
    const hasLegacyName = Boolean(columns.name);

    await sequelize.transaction(async (transaction) => {
      const candidates = await sequelize.query(
        `SELECT id, code${hasLegacyName ? ', name' : ''}
         FROM permissions
         WHERE code = :code${hasLegacyName ? ' OR name = :code' : ''}
         FOR UPDATE`,
        { replacements: { code }, transaction, type: Sequelize.QueryTypes.SELECT }
      );

      if (candidates.length !== 1) {
        throw new Error(`Cannot resolve permission "${code}" uniquely. Inspect candidate rows: ${JSON.stringify(candidates)}`);
      }

      const permission = candidates[0];
      if (permission.code === code) return;
      if (permission.name !== code || permission.code !== null) {
        throw new Error(`Cannot backfill permission "${code}". Inspect conflicting row: ${JSON.stringify(permission)}`);
      }

      const updated = await queryInterface.bulkUpdate(
        'permissions',
        { code, updated_at: new Date() },
        { id: permission.id, code: null },
        { transaction }
      );
      if (updated !== 1) throw new Error(`Expected to backfill one permission "${code}" at id ${permission.id}, updated ${updated}`);
    });
  },

  async down() {
    throw new Error('Permission code backfill is forward-only.');
  }
};
