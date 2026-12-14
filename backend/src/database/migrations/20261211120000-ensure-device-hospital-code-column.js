'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    const { hospital_code: column } = await queryInterface.describeTable('devices');
    if (!column) {
      await queryInterface.addColumn('devices', 'hospital_code', {
        type: Sequelize.STRING(100),
        allowNull: true
      });
      return;
    }
    if (column.type.toUpperCase() !== 'VARCHAR(100)' || !column.allowNull) {
      throw new Error(`devices.hospital_code must be a nullable VARCHAR(100); found ${column.type} (allowNull=${column.allowNull})`);
    }
  },

  async down() {
    throw new Error('Device hospital-code migration is forward-only.');
  }
};
