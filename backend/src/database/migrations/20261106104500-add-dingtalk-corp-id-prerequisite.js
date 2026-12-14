'use strict';

/**
 * Add the legacy-compatible column needed to identify invalid historical
 * DingTalk bindings before the authentication constraint migration runs.
 * The column remains nullable; the following cleanup migration removes the
 * confirmed orphan user rows, and the authentication migration adds the pair
 * constraint afterwards.
 */
module.exports = {
  async up(queryInterface, Sequelize) {
    const columns = await queryInterface.describeTable('users');
    if (!columns.dingtalk_corp_id) {
      await queryInterface.addColumn('users', 'dingtalk_corp_id', {
        type: Sequelize.STRING(128),
        allowNull: true
      });
    }
  },

  async down() {
    throw new Error('DingTalk corp-id prerequisite is forward-only; remove it with a reviewed production migration.');
  }
};
