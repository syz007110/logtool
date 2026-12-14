'use strict';

const { readFile } = require('node:fs/promises');
const path = require('node:path');
const mysql = require('mysql2/promise');

module.exports = {
  async up(queryInterface) {
    const tables = (await queryInterface.showAllTables()).map(String);
    const applicationTables = tables.filter(table => table !== 'SequelizeMeta');
    if (applicationTables.length) {
      const missing = ['users', 'devices', 'logs'].filter(table => !applicationTables.includes(table));
      if (missing.length) throw new Error(`Cannot adopt incomplete MySQL baseline. Missing tables: ${missing.join(', ')}`);
      return;
    }

    // Multi-statement execution is limited to this checked-in baseline.
    const { host, port, username, password, database } = queryInterface.sequelize.config;
    const sql = await readFile(path.resolve(__dirname, '../../../../infrastructure/database/mysql/init.sql'), 'utf8');
    const connection = await mysql.createConnection({
      host, port, user: username, password, database, multipleStatements: true
    });
    try {
      await connection.query(sql);
    } finally {
      await connection.end();
    }
  },

  async down() {
    throw new Error('MySQL baseline is forward-only.');
  }
};
