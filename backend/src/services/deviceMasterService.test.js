'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { AUDIT_EVENT_DEFINITIONS } = require('../audit/eventDefinitions');
const { validateDeviceId, extractDeviceIdFromPath, extractDeviceIdFromFileName } = require('../utils/deviceIdExtractor');
const { buildDeviceNumber, createDeviceMasterService, DeviceMasterError } = require('./deviceMasterService');

test('builds zero-padded numbers with no suffix or the canonical MMS suffix', () => {
  for (const suffix of [undefined, null, '', '  ']) {
    assert.equal(buildDeviceNumber('4371', '7', 3, suffix), '4371-007');
  }
  assert.equal(buildDeviceNumber('4371', '7', 3, ' mms '), '4371-007-MMS');
});

test('rejects unconfigured or malformed suffix inputs', () => {
  for (const suffix of ['TEST', '-MMS', 'mmſ', ['MMS'], 123]) {
    assert.throws(() => buildDeviceNumber('4371', '7', 3, suffix), { code: 'DEVICE_NUMBER_INVALID' });
  }
});

test('number validation and extraction recognize the configured suffix without truncating unknown ones', () => {
  for (const number of ['block4-4', '4371-007', '4371-007-mms']) {
    assert.equal(validateDeviceId(number), true);
    assert.equal(extractDeviceIdFromPath(`/uploads/${number}/logs`), number);
    assert.equal(extractDeviceIdFromFileName(`archive_${number}_logs.zip`), number);
  }
  assert.equal(validateDeviceId('4371-007-TEST'), false);
  assert.equal(extractDeviceIdFromPath('/uploads/4371-007-TEST/logs'), null);
  assert.equal(extractDeviceIdFromFileName('archive_4371-007-TEST_logs.zip'), null);
});

test('rejects a number wider than the model rule', () => {
  assert.throws(() => buildDeviceNumber('4371', '1000', 3), (error) => error.code === 'DEVICE_NUMBER_INVALID');
});

function fakeService({ active = true, seriesActive = true, existing = null, hospitalStatus = true, deviceToUpdate = null } = {}) {
  const created = [];
  const events = [];
  const model = { findByPk: async () => ({ id: 2, device_model: '4371', series_id: 1, number_digits: 3, is_active: active }) };
  const series = { findByPk: async () => ({ id: 1, is_active: seriesActive }) };
  const hospital = { findByPk: async () => ({ id: 3, hospital_code: 'CN-SC-0001', status: hospitalStatus }) };
  const device = {
    findOne: async () => existing,
    create: async (value) => { const row = { id: 10, ...value }; created.push(row); return row; },
    findByPk: async () => deviceToUpdate
  };
  const db = { transaction: async (work) => work({}) };
  const audit = { record: async (context, event, options) => { events.push({ event, options }); } };
  const referenceGuard = { withDeviceLock: async (id, work) => work(), assertNoReferences: async () => {} };
  return { service: createDeviceMasterService({ db, device, model, series, hospital, audit, referenceGuard }), created, events };
}

test('creates a device using the model series and hospital', async () => {
  const { service, created } = fakeService();
  const row = await service.create({ seriesId: '1', deviceModelId: 2, number: '7', suffixCode: 'MMS', hospitalId: 3 }, { actor: { type: 'SYSTEM' } });
  assert.equal(row.device_id, '4371-007-MMS');
  assert.equal(created[0].series_id, 1);
  assert.equal(created[0].hospital_id, 3);
});

test('requires a positive series and model id even when called without the controller', async () => {
  const { service, created, events } = fakeService();
  for (const field of ['seriesId', 'deviceModelId']) {
    for (const value of [undefined, null, '', 0, -1, 1.5, true, [1], 'SR']) {
      await assert.rejects(service.create({ seriesId: 1, deviceModelId: 2, number: 7, [field]: value }),
        { name: 'DeviceMasterError', code: 'INVALID_INPUT' });
    }
  }
  assert.equal(created.length, 0);
  assert.equal(events.length, 0);
});

test('rejects a model from another series before writing and audits the attempted binding independently', async () => {
  const { service, created, events } = fakeService();
  await assert.rejects(service.create({ seriesId: 3, deviceModelId: 2, number: 7 }),
    { name: 'DeviceMasterError', code: 'DEVICE_MODEL_SERIES_MISMATCH' });
  assert.equal(created.length, 0);
  assert.deepEqual(events, [{
    event: { eventCode: 'DEVICE.CREATED', outcome: 'DENIED', reasonCode: 'DEVICE_MODEL_SERIES_MISMATCH', details: { seriesId: 3, deviceModelId: 2 } },
    options: undefined
  }]);
});

test('rejects a matching but inactive series', async () => {
  const { service, created } = fakeService({ seriesActive: false });
  await assert.rejects(service.create({ seriesId: 1, deviceModelId: 2, number: 7 }), { code: 'DEVICE_SERIES_INVALID' });
  assert.equal(created.length, 0);
});

test('does not create a device from an inactive model', async () => {
  const { service } = fakeService({ active: false });
  await assert.rejects(service.create({ seriesId: 1, deviceModelId: 2, number: '1' }), (error) => error instanceof DeviceMasterError && error.code === 'DEVICE_MODEL_INACTIVE');
});

test('does not bind a new device to an inactive hospital', async () => {
  const { service } = fakeService({ hospitalStatus: false });
  await assert.rejects(service.create({ seriesId: 1, deviceModelId: 2, number: '1', hospitalId: 3 }), (error) => error instanceof DeviceMasterError && error.code === 'HOSPITAL_INACTIVE');
});

test('an omitted or unchanged hospital does not require an active model or create an audit', async () => {
  const device = { id: 10, hospital_id: 3, hospital_code: 'CN-SC-0001' };
  const { service, events } = fakeService({ active: false, hospitalStatus: false, deviceToUpdate: device });
  assert.equal(await service.updateHospital(device.id, undefined), device);
  assert.equal(await service.updateHospital(device.id, '3'), device);
  assert.equal(device.hospital_id, 3);
  assert.deepEqual(events, []);
});

test('rejects a hospital change to a disabled hospital and allows an explicit clear', async () => {
  const device = { id: 10, hospital_id: 4, hospital_code: 'CN-SC-0002', save: async () => {} };
  const { service, events } = fakeService({ hospitalStatus: false, deviceToUpdate: device });
  await assert.rejects(service.updateHospital(device.id, 3), { code: 'HOSPITAL_INACTIVE' });
  assert.equal(device.hospital_id, 4);
  assert.deepEqual(events, []);

  await service.updateHospital(device.id, null);
  assert.equal(device.hospital_id, null);
  assert.equal(device.hospital_code, null);
  assert.deepEqual(events[0].event.details, { oldHospitalId: 4, newHospitalId: null });
});

test('audits deletion of an unreferenced historical device without a series or model', async () => {
  let deleted = false;
  const device = { id: 10, series_id: null, device_model_id: null, destroy: async () => { deleted = true; } };
  const { service, events } = fakeService({ deviceToUpdate: device });
  await service.remove(device.id);
  assert.equal(deleted, true);
  const { event } = events[0];
  assert.equal(event.eventCode, 'DEVICE.DELETED');
  assert.deepEqual(event.details, { seriesId: null, deviceModelId: null });
  AUDIT_EVENT_DEFINITIONS[event.eventCode].validateDetails(event.details, event.outcome);
});

test('audits a deletion denied by business references after the transaction rolls back', async () => {
  const events = [];
  const device = { id: 10, series_id: 1, device_model_id: 2, destroy: async () => assert.fail('device must not be deleted') };
  const service = createDeviceMasterService({
    db: { transaction: async (work) => work({ LOCK: { UPDATE: 'UPDATE' } }) },
    device: { findByPk: async () => device },
    audit: { record: async (_context, event) => { events.push(event); } },
    referenceGuard: {
      withDeviceLock: async (_id, work) => work(),
      assertNoReferences: async () => { throw Object.assign(new Error('in use'), { code: 'DEVICE_IN_USE', details: { mysql: { logs: 1 }, postgres: { surgeries: 0 } } }); }
    }
  });

  await assert.rejects(service.remove(10, { actor: { type: 'SYSTEM' } }), { code: 'DEVICE_IN_USE' });
  assert.deepEqual(events, [{
    eventCode: 'DEVICE.DELETED', outcome: 'DENIED', reasonCode: 'DEVICE_IN_USE',
    target: { type: 'DEVICE', id: 10 }, details: { mysql: { logs: 1 }, postgres: { surgeries: 0 } }
  }]);
});
