'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createDeviceReferenceGuard, DeviceReferenceGuardError } = require('./deviceReferenceGuard');

function referenceModel(count) {
  return {
    rawAttributes: { device_id: {} },
    count: async () => count
  };
}

const device = { id: 7, device_id: '4371-001' };

test('blocks deletion when PostgreSQL references exist', async () => {
  const guard = createDeviceReferenceGuard({
    mysqlReferences: { logs: referenceModel(0) },
    postgres: { query: async () => [[{ count: 1 }]] }
  });
  await assert.rejects(
    guard.assertNoReferences(device),
    (error) => error instanceof DeviceReferenceGuardError && error.code === 'DEVICE_IN_USE'
  );
});

test('allows deletion when all references are empty', async () => {
  const guard = createDeviceReferenceGuard({
    mysqlReferences: { logs: referenceModel(0) },
    postgres: { query: async () => [[{ count: 0 }]] }
  });
  const counts = await guard.assertNoReferences(device);
  assert.deepEqual(counts, { mysql: { logs: 0 }, postgres: { surgeries: 0, surgeryAnalysisTaskMeta: 0 } });
});

test('does not treat a failed PostgreSQL check as having no references', async () => {
  const failure = new Error('PostgreSQL is unavailable');
  const guard = createDeviceReferenceGuard({
    mysqlReferences: {},
    postgres: { query: async () => { throw failure; } }
  });
  await assert.rejects(guard.assertNoReferences(device), failure);
});

test('a timed-out lock never runs the operation and closes its connection', async () => {
  let closed = false;
  const guard = createDeviceReferenceGuard({
    openLockConnection: async () => ({
      execute: async (sql, values) => {
        assert.match(sql, /GET_LOCK/);
        assert.deepEqual(values, ['device-ref:7']);
        return [[{ acquired: 0 }]];
      },
      destroy: () => { closed = true; }
    })
  });
  await assert.rejects(guard.withDeviceLock(device.id, () => assert.fail('operation ran without the lock')),
    { code: 'DEVICE_REFERENCE_LOCK_TIMEOUT' });
  assert.equal(closed, true);
});

test('a PostgreSQL write rechecks an explicit ID under the lock and never falls back to its number', async () => {
  const statements = [];
  const guard = createDeviceReferenceGuard({
    openLockConnection: async () => ({
      execute: async (sql) => {
        statements.push(sql);
        return [sql.includes('GET_LOCK') ? [{ acquired: 1 }] : []];
      },
      destroy: () => statements.push('close')
    }),
    postgres: { transaction: () => assert.fail('transaction started for a missing device') }
  });

  await assert.rejects(guard.withPostgresReference({ device_ref_id: device.id, device_id: device.device_id },
    () => assert.fail('write ran for a missing device')), { code: 'DEVICE_NOT_FOUND' });
  assert.deepEqual(statements.map(sql => sql.match(/GET_LOCK|FROM devices|RELEASE_LOCK|close/)[0]),
    ['GET_LOCK', 'FROM devices', 'RELEASE_LOCK', 'close']);
});

test('task metadata uses the ID shared by its source logs and rejects mixed ownership', async () => {
  const guard = createDeviceReferenceGuard();
  const data = { device_id: device.device_id };
  assert.deepEqual(await guard.resolvePostgresReferenceFromLogs(data, [7, 7]), { ...data, device_ref_id: 7 });
  await assert.rejects(guard.resolvePostgresReferenceFromLogs(data, [8, null]), { code: 'DEVICE_AMBIGUOUS' });
  await assert.rejects(guard.resolvePostgresReferenceFromLogs(data, [7, 8]), { code: 'DEVICE_AMBIGUOUS' });
});

test('metadata without an internal device ID fails closed', async () => {
  const guard = createDeviceReferenceGuard();
  await assert.rejects(guard.resolvePostgresReference({ device_id: device.device_id }), { code: 'INVALID_DEVICE' });
});
