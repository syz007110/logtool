'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    const columns = await queryInterface.describeTable('users');
    if (!columns.auth_session_version) {
      await queryInterface.addColumn('users', 'auth_session_version', {
        type: Sequelize.INTEGER.UNSIGNED,
        allowNull: false,
        defaultValue: 0
      });
    }
  },
  async down() {
    throw new Error('Auth session version migration is not automatically reversible.');
  }
};
