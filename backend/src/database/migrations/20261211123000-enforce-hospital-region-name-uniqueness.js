'use strict';

const indexName = 'uk_hospital_region_normalized_name';
const columns = ['region_id', 'normalized_name'];

module.exports = {
  async up(queryInterface, Sequelize) {
    const existing = (await queryInterface.showIndex('hospital_master')).find(index => index.name === indexName);
    if (existing) {
      if (!existing.unique || existing.fields.map(field => field.attribute).join(',') !== columns.join(',')) {
        throw new Error(`Incompatible hospital index ${indexName}. Review its definition before continuing.`);
      }
      return;
    }

    const duplicates = await queryInterface.sequelize.query(
      `SELECT region_id, normalized_name, GROUP_CONCAT(id ORDER BY id) AS hospital_ids
         FROM hospital_master
        WHERE region_id IS NOT NULL AND normalized_name IS NOT NULL
        GROUP BY region_id, normalized_name
       HAVING COUNT(*) > 1`,
      { type: Sequelize.QueryTypes.SELECT }
    );
    if (duplicates.length) {
      throw new Error(`Duplicate hospitals require review: ${JSON.stringify(duplicates)}`);
    }
    await queryInterface.addIndex('hospital_master', columns, { name: indexName, unique: true });
  },

  async down() {
    throw new Error('Hospital name uniqueness migration is forward-only.');
  }
};
