'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createDeviceResolutionService, DeviceResolutionError } = require('./deviceResolutionService');

function record(value) {
  return { toJSON: () => value };
}

function serviceWith(findAll, findByPk = async () => null) {
  const model = { findAll, findByPk };
  const dict = {};
  return createDeviceResolutionService({ device: model, deviceModel: dict, deviceSeries: dict, hospital: dict });
}

test('resolves by immutable internal device id', async () => {
  const service = serviceWith(async () => [], async (id) => record({ id, device_id: '4371-001', series_id: 1, device_model_id: 2 }));
  const context = await service.resolve({ deviceId: 9 });
  assert.equal(context.deviceId, 9);
  assert.equal(context.deviceNumber, '4371-001');
});

test('requires series when resolving a device number', async () => {
  const service = serviceWith(async () => []);
  await assert.rejects(
    service.resolve({ deviceNumber: '4371-001' }),
    (error) => error instanceof DeviceResolutionError && error.code === 'DEVICE_SERIES_REQUIRED'
  );
});

test('resolves by series and number without guessing across series', async () => {
  const service = serviceWith(async (options) => {
    assert.deepEqual(options.where, { series_id: 2, device_id: 'SA-001' });
    return [record({ id: 4, device_id: 'SA-001', series_id: 2 })];
  });
  const context = await service.resolve({ seriesId: 2, deviceNumber: ' SA-001 ' });
  assert.equal(context.deviceId, 4);
});

test('rejects an ambiguous series-number match', async () => {
  const service = serviceWith(async () => [record({ id: 1 }), record({ id: 2 })]);
  await assert.rejects(
    service.resolveBySeriesAndNumber(1, 'DUP-001'),
    (error) => error instanceof DeviceResolutionError && error.code === 'DEVICE_AMBIGUOUS'
  );
});

test('does not accept both internal id and external lookup fields', async () => {
  const service = serviceWith(async () => []);
  await assert.rejects(
    service.resolve({ deviceId: 1, seriesId: 2, deviceNumber: 'X-001' }),
    (error) => error instanceof DeviceResolutionError && error.code === 'INVALID_INPUT'
  );
});
