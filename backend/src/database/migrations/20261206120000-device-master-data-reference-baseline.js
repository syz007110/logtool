'use strict';

/**
 * Device master-data baseline for the production schema.
 *
 * This migration is deliberately additive. Production contains legacy device
 * numbers and a small number of orphaned references, so it records those
 * cases instead of making an unsafe NOT NULL/FK change in the same release.
 * A later cleanup migration can tighten the constraints after the issue table
 * is empty.
 */
module.exports = {
  async up(queryInterface, Sequelize) {
    const { sequelize } = queryInterface;
    const hasTable = async (table) => {
      const [rows] = await sequelize.query(
        'SELECT COUNT(*) AS count FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = :table',
        { replacements: { table }, type: Sequelize.QueryTypes.SELECT }
      );
      return Number(rows.count) > 0;
    };
    const hasColumn = async (table, column) => {
      const [rows] = await sequelize.query(
        'SELECT COUNT(*) AS count FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = :table AND column_name = :column',
        { replacements: { table, column }, type: Sequelize.QueryTypes.SELECT }
      );
      return Number(rows.count) > 0;
    };
    const indexes = async (table) => queryInterface.showIndex(table);
    const hasIndex = async (table, name) => (await indexes(table)).some((item) => item.name === name);
    const addColumn = async (table, column, definition) => {
      if (!(await hasColumn(table, column))) await queryInterface.addColumn(table, column, definition);
    };
    const addIndex = async (table, fields, name, options = {}) => {
      if (!(await hasIndex(table, name))) await queryInterface.addIndex(table, fields, { ...options, name });
    };

    const requiredTables = [
      'device_series_dict', 'device_model_dict', 'devices', 'device_keys',
      'logs', 'motion_data_files', 'feedbacks', 'geo_country', 'geo_region',
      'hospital_master'
    ];
    for (const table of requiredTables) {
      if (!(await hasTable(table))) throw new Error(`Device master-data migration requires table ${table}`);
    }

    await addColumn('device_model_dict', 'number_digits', {
      type: Sequelize.INTEGER.UNSIGNED,
      allowNull: false,
      defaultValue: 3,
      comment: 'Numeric device-number suffix width for this model'
    });

    // Keep the fixed series catalog data in sync without creating a UI-maintained catalog.
    await sequelize.query(
      `UPDATE device_series_dict
       SET series_name_zh = CASE series_code WHEN 'SR' THEN 'SR系列' WHEN 'SA' THEN 'SA系列' ELSE series_name_zh END,
           series_name_en = CASE series_code WHEN 'SR' THEN 'SR Series' WHEN 'SA' THEN 'SA Series' ELSE series_name_en END,
           is_active = 1,
           updated_at = CURRENT_TIMESTAMP
       WHERE series_code IN ('SR', 'SA')`
    );

    await queryInterface.createTable('device_reference_migration_issues', {
      id: { type: Sequelize.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      source_table: { type: Sequelize.STRING(64), allowNull: false },
      source_pk: { type: Sequelize.STRING(128), allowNull: false },
      source_device_id: { type: Sequelize.STRING(100), allowNull: true },
      issue_code: { type: Sequelize.STRING(64), allowNull: false },
      details: { type: Sequelize.JSON, allowNull: true },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP') }
    }).catch(async (error) => {
      if (!/already exists/i.test(error.message)) throw error;
    });
    await addIndex('device_reference_migration_issues', ['source_table', 'source_pk', 'issue_code'], 'uk_device_ref_issue', { unique: true });

    const refTables = [
      ['device_keys', 'id'], ['logs', 'id'], ['motion_data_files', 'id'], ['feedbacks', 'id']
    ];
    for (const [table] of refTables) {
      await addColumn(table, 'device_ref_id', { type: Sequelize.INTEGER, allowNull: true });
      await addIndex(table, ['device_ref_id'], `idx_${table}_device_ref_id`);
      await sequelize.query(
        `UPDATE ${table} source
         LEFT JOIN devices d ON d.device_id = source.device_id
         SET source.device_ref_id = d.id
         WHERE source.device_ref_id IS NULL AND d.id IS NOT NULL`
      );
      await sequelize.query(
        `INSERT IGNORE INTO device_reference_migration_issues
           (source_table, source_pk, source_device_id, issue_code, details)
         SELECT :table, CAST(source.id AS CHAR), source.device_id, 'DEVICE_ID_NOT_FOUND',
                JSON_OBJECT('message', 'Legacy device_id has no matching device')
         FROM ${table} source
         LEFT JOIN devices d ON d.device_id = source.device_id
         WHERE source.device_id IS NOT NULL AND d.id IS NULL`,
        { replacements: { table } }
      );
    }

    // Regions are unique within a country, not globally. Add an explicit 00
    // placeholder for countries that currently have no regional dictionary.
    // The legacy schema has a foreign key from hospital_master.region_code to
    // the globally-unique region_code index. Remove it before changing the
    // key to the correct country-scoped relationship.
    const hospitalConstraints = await sequelize.query(
      `SELECT CONSTRAINT_NAME FROM information_schema.REFERENTIAL_CONSTRAINTS
       WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'hospital_master' AND CONSTRAINT_NAME = 'fk_hospital_region'`,
      { type: Sequelize.QueryTypes.SELECT }
    );
    if (hospitalConstraints.length) await queryInterface.removeConstraint('hospital_master', 'fk_hospital_region');

    const regionIndexes = await indexes('geo_region');
    const globalRegionUnique = regionIndexes.find((item) => item.unique && item.fields?.map((f) => f.attribute).join(',') === 'region_code');
    if (globalRegionUnique) await queryInterface.removeIndex('geo_region', globalRegionUnique.name);
    await addIndex('geo_region', ['country_code', 'region_code'], 'uk_geo_region_country_code');
    await addIndex('hospital_master', ['country_code', 'region_code'], 'idx_hospital_country_region');
    const hospitalRegionFk = await sequelize.query(
      `SELECT CONSTRAINT_NAME FROM information_schema.REFERENTIAL_CONSTRAINTS
       WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'hospital_master' AND CONSTRAINT_NAME = 'fk_hospital_region_country'`,
      { type: Sequelize.QueryTypes.SELECT }
    );
    if (!hospitalRegionFk.length) {
      await queryInterface.addConstraint('hospital_master', {
        fields: ['country_code', 'region_code'],
        type: 'foreign key',
        name: 'fk_hospital_region_country',
        references: { table: 'geo_region', fields: ['country_code', 'region_code'] },
        onUpdate: 'CASCADE',
        onDelete: 'RESTRICT'
      });
    }
    await sequelize.query(
      `INSERT INTO geo_region
         (country_code, region_code, region_name, region_name_en, level, status, created_at, updated_at)
       SELECT c.country_code, '00', '未分区', 'Unassigned', 'placeholder', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
       FROM geo_country c
       WHERE NOT EXISTS (
         SELECT 1 FROM geo_region r WHERE r.country_code = c.country_code
       )`
    );

    await addColumn('hospital_master', 'region_id', { type: Sequelize.INTEGER, allowNull: true });
    await addColumn('hospital_master', 'normalized_name', { type: Sequelize.STRING(255), allowNull: true });
    await sequelize.query(
      `UPDATE hospital_master h
       LEFT JOIN geo_region r ON r.country_code = h.country_code AND r.region_code = h.region_code
       SET h.region_id = r.id
       WHERE h.region_id IS NULL AND r.id IS NOT NULL`
    );
    await sequelize.query(
      `UPDATE hospital_master h
       LEFT JOIN geo_region r ON r.country_code = h.country_code AND r.region_code = '00'
       SET h.region_code = '00', h.region_id = r.id
       WHERE h.region_code IS NULL AND r.id IS NOT NULL`
    );
    await sequelize.query(
      `UPDATE hospital_master
       SET normalized_name = LOWER(TRIM(hospital_name_std))
       WHERE normalized_name IS NULL`
    );
    await addIndex('hospital_master', ['region_id', 'normalized_name'], 'idx_hospital_region_normalized_name');

    await queryInterface.createTable('hospital_code_counters', {
      country_code: { type: Sequelize.STRING(16), allowNull: false, primaryKey: true },
      region_code: { type: Sequelize.STRING(64), allowNull: false, primaryKey: true },
      next_sequence: { type: Sequelize.INTEGER.UNSIGNED, allowNull: false, defaultValue: 1 },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP') }
    }).catch(async (error) => {
      if (!/already exists/i.test(error.message)) throw error;
    });
    await sequelize.query(
      `INSERT INTO hospital_code_counters (country_code, region_code, next_sequence)
       SELECT h.country_code, COALESCE(h.region_code, '00'),
              LEAST(10000, COALESCE(MAX(CAST(RIGHT(h.hospital_code, 4) AS UNSIGNED)), 0) + 1)
       FROM hospital_master h
       GROUP BY h.country_code, COALESCE(h.region_code, '00')
       ON DUPLICATE KEY UPDATE next_sequence = GREATEST(next_sequence, VALUES(next_sequence)), updated_at = CURRENT_TIMESTAMP`
    );

    // Device numbers are unique inside a series. Keep the legacy global index
    // only until this migration can prove the composite key is valid.
    const deviceIndexes = await indexes('devices');
    const globalDeviceUnique = deviceIndexes.find((item) => item.unique && item.fields?.map((f) => f.attribute).join(',') === 'device_id');
    if (globalDeviceUnique) await queryInterface.removeIndex('devices', globalDeviceUnique.name);
    await addIndex('devices', ['series_id', 'device_id'], 'uk_devices_series_device_id', { unique: true });
  },

  async down() {
    throw new Error('Device master-data baseline is forward-only; resolve recorded data issues before tightening or rollback.');
  }
};
