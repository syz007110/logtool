'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createDeviceModelService } = require('./deviceModelService');

function service({ active = true, duplicate = null, inUse = 0 } = {}) {
  const model = {
    findByPk: async (id) => ({ id, device_model: '4371', series_id: 1, is_active: active, save: async () => {}, destroy: async () => {} }),
    findOne: async () => duplicate,
    create: async (value) => ({ id: 7, ...value })
  };
  const series = { findByPk: async () => ({ id: 1, is_active: true }) };
  const device = { count: async () => inUse };
  const db = { transaction: async (work) => work({}) };
  return createDeviceModelService({ db, model, series, device, audit: { record: async () => {} } });
}

test('creates an uppercase model with three digit numbering', async () => {
  const record = await service().create({ seriesId: 1, name: 'BLOCK4' }, { actor: { type: 'SYSTEM' } });
  assert.equal(record.device_model, 'BLOCK4');
  assert.equal(record.number_digits, 3);
});

test('rejects model names outside the configured format', async () => {
  await assert.rejects(service().create({ seriesId: 1, name: 'block-4' }), (error) => error.code === 'DEVICE_MODEL_INVALID');
});

test('prevents deletion of a referenced model and records denied audit', async () => {
  const events = [];
  const modelService = createDeviceModelService({
    db: { transaction: async (work) => work({}) },
    model: { findByPk: async (id) => ({ id, series_id: 1, destroy: async () => {} }) },
    device: { count: async () => 1 },
    audit: { record: async (context, event) => events.push(event) }
  });
  await assert.rejects(modelService.remove(7, { actor: { type: 'SYSTEM' } }), (error) => error.code === 'DEVICE_MODEL_IN_USE');
  assert.equal(events[0].outcome, 'DENIED');
  assert.equal(events[0].reasonCode, 'DEVICE_MODEL_IN_USE');
});
