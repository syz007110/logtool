'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { Op } = require('sequelize');
const { createHospitalMasterService } = require('./hospitalMasterService');

function makeService() {
  const db = {
    transaction: async (work) => work({}),
    query: async (sql) => {
      if (sql.startsWith('SELECT')) return [[{ next_sequence: 7 }]];
      return [[]];
    }
  };
  const country = { findByPk: async () => ({ country_code: 'CN' }) };
  const region = { findByPk: async () => ({ id: 3, country_code: 'CN', region_code: 'SC' }), findOne: async () => ({ id: 3, country_code: 'CN', region_code: 'SC' }) };
  const hospital = { findOne: async () => null, create: async (value) => ({ id: 8, ...value }) };
  return createHospitalMasterService({ db, country, region, hospital, audit: { record: async () => {} } });
}

test('normalizes hospital names and allocates a region-scoped code', async () => {
  const result = await makeService().resolveOrCreate({ countryCode: 'cn', regionCode: 'SC', name: '  上海  医院 ' }, { actor: { type: 'SYSTEM' } });
  assert.equal(result.created, true);
  assert.equal(result.hospital.hospital_code, 'CN-SC-0007');
  assert.equal(result.hospital.normalized_name, '上海 医院');
});

test('rejects an empty hospital name', async () => {
  await assert.rejects(makeService().resolveOrCreate({ countryCode: 'CN', regionCode: 'SC', name: ' ' }), (error) => error.code === 'HOSPITAL_NAME_INVALID');
});

test('normalizes and escapes suggestion keywords and bounds the location query', async () => {
  let options;
  const service = createHospitalMasterService({
    hospital: { findAll: async query => { options = query; return []; } }
  });
  await assert.rejects(service.suggest({ query: '医' }), { code: 'SEARCH_TOO_SHORT' });
  await service.suggest({ query: '  Ａ％＿ ', countryCode: 'CN', regionId: 3 });
  assert.equal(options.where.country_code, 'CN');
  assert.equal(options.where.region_id, 3);
  assert.equal(options.where.status, true);
  assert.equal(options.where[Op.or][0].normalized_name[Op.like], '%a\\%\\_%');
  assert.equal(options.limit, 20);
});

test('rejects deleting a referenced hospital and records denied audit', async () => {
  const events = [];
  const service = createHospitalMasterService({
    db: { transaction: async (work) => work({}), query: async () => [[]] },
    hospital: { findByPk: async (id) => ({ id, country_code: 'CN', region_code: 'SC', destroy: async () => {} }) },
    device: { count: async () => 2 },
    audit: { record: async (context, event) => events.push(event) }
  });
  await assert.rejects(service.remove(8, { actor: { type: 'SYSTEM' } }), (error) => error.code === 'HOSPITAL_IN_USE');
  assert.equal(events[0].outcome, 'DENIED');
  assert.equal(events[0].reasonCode, 'HOSPITAL_IN_USE');
  assert.equal(events[0].details.deviceCount, 2);
});
