'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    const { sequelize } = queryInterface;
    const columns = await queryInterface.describeTable('roles');
    if (!columns.name || columns.name.allowNull) {
      const rows = await sequelize.query(
        `SELECT id FROM roles
         WHERE (name_en IS NULL OR CHAR_LENGTH(name_en) NOT BETWEEN 1 AND 50)
           ${columns.name ? 'AND name IS NULL' : ''}`,
        { type: Sequelize.QueryTypes.SELECT }
      );
      if (rows.length) throw new Error(`Cannot backfill roles.name from name_en. Inspect role IDs: ${rows.map(row => row.id).join(', ')}`);

      if (!columns.name) {
        await queryInterface.addColumn('roles', 'name', { type: Sequelize.STRING(50), allowNull: true });
      }
      await sequelize.query('UPDATE roles SET name = name_en WHERE name IS NULL');
      await queryInterface.changeColumn('roles', 'name', { type: Sequelize.STRING(50), allowNull: false });
    }
    if (!columns.description) {
      await queryInterface.addColumn('roles', 'description', { type: Sequelize.STRING(255), allowNull: true });
    }
  },

  async down() {
    throw new Error('Role model column migration is forward-only.');
  }
};
