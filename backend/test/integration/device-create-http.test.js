'use strict';

require('../../src/testing/loadTestEnvironment');
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const jwt = require('jsonwebtoken');
const { createApp } = require('../../src/createApp');
const { sequelize } = require('../../src/models');
const { defineAssociations } = require('../../src/models/associations');
const { postgresqlSequelize } = require('../../src/config/postgresql');
const Device = require('../../src/models/device');
const DeviceModel = require('../../src/models/device_model_dict');
const DeviceSeries = require('../../src/models/device_series_dict');
const Log = require('../../src/models/log');
const MotionDataFile = require('../../src/models/motion_data_file');
const Feedback = require('../../src/models/feedback');
const Surgery = require('../../src/models/surgery');
const SurgeryAnalysisTaskMeta = require('../../src/models/surgeryAnalysisTaskMeta');
const SurgeryExportPending = require('../../src/models/surgeryExportPending');
const GeoCountry = require('../../src/models/geo_country');
const GeoRegion = require('../../src/models/geo_region');
const Hospital = require('../../src/models/hospital_master');
const AuditLog = require('../../src/models/audit_log');
const User = require('../../src/models/user');
const Role = require('../../src/models/role');
const Permission = require('../../src/models/permission');
const RolePermission = require('../../src/models/role_permission');
const UserRole = require('../../src/models/user_role');
const { deviceMasterService } = require('../../src/services/deviceMasterService');

const postgresIntegration = process.env.DEVICE_REFERENCE_POSTGRES_INTEGRATION === 'true';
let server, url, creator, role, unprivileged, surgeryOperator, model, otherSeries, otherModel, historicalDevice;
const countries = [], regions = [], hospitals = [];

test.before(async () => {
  if (postgresIntegration) {
    assert.equal(process.env.POSTGRES_TEST_DB, 'surgery_analytics_test');
    assert.ok(process.env.POSTGRES_HOST && process.env.POSTGRES_PORT);
  }
  defineAssociations();
  const tag = randomBytes(5).toString('hex');
  const series = await DeviceSeries.findOne({ where: { series_code: 'SA' }, rejectOnEmpty: true });
  otherSeries = await DeviceSeries.findOne({ where: { series_code: 'SR' }, rejectOnEmpty: true });
  model = await DeviceModel.create({ device_model: `TEST${tag.toUpperCase()}`, series_id: series.id });
  otherModel = await DeviceModel.create({ device_model: model.device_model, series_id: otherSeries.id });

  for (const [index, status] of [true, true, false].entries()) {
    const countryCode = `T${tag}${index}`.toUpperCase();
    countries.push(await GeoCountry.create({ country_code: countryCode, country_name: `Test country ${index}` }));
    const region = await GeoRegion.create({ country_code: countryCode, region_code: '00', region_name: `Region ${index} ${tag}` });
    regions.push(region);
    hospitals.push(await Hospital.create({
      hospital_code: `${countryCode}-00-0001`,
      hospital_name_std: `Hospital ${index} ${tag}`,
      normalized_name: `hospital ${index} ${tag}`,
      country_code: countryCode,
      region_code: region.region_code,
      region_id: region.id,
      status
    }));
  }

  creator = await User.create({ username: `creator_${tag}` });
  unprivileged = await User.create({ username: `reader_${tag}` });
  const now = new Date();
  role = await Role.create({
    code: `device_create_${tag}`,
    name: 'Device creator',
    name_zh: '创建设备',
    name_en: 'Device creator',
    created_at: now,
    updated_at: now
  });
  for (const code of ['device:create', 'device:read', 'device:update', 'device:delete']) {
    const permission = await Permission.findOne({ where: { code } });
    assert.ok(permission, `Migration must seed permission ${code}`);
    await RolePermission.create({ role_id: role.id, permission_id: permission.id, created_at: now });
  }
  await UserRole.create({ user_id: creator.id, role_id: role.id, created_at: now });

  const app = createApp({ testMode: true });
  if (postgresIntegration) {
    // These requests exercise cross-database references; device permissions are tested with creator.
    const adminRole = await Role.findOne({ where: { code: 'super_admin' }, rejectOnEmpty: true });
    surgeryOperator = await User.create({ username: `surgery_operator_${tag}` });
    await UserRole.create({ user_id: surgeryOperator.id, role_id: adminRole.id, created_at: now });
    app.use('/api/surgery-statistics', require('../../src/routes/surgeryStatistics'));
  }
  await new Promise(resolve => { server = app.listen(0, '127.0.0.1', resolve); });
  url = `http://127.0.0.1:${server.address().port}/api`;
});

test.after(async () => {
  try {
    if (server) await new Promise(resolve => server.close(resolve));
    if (historicalDevice) await historicalDevice.destroy();
    for (const fixture of [model, otherModel].filter(Boolean)) {
      await Device.destroy({ where: { device_model_id: fixture.id } });
      await fixture.destroy();
    }
    for (const item of [...hospitals, ...regions, ...countries]) await item.destroy();
    if (role) {
      await UserRole.destroy({ where: { role_id: role.id } });
      await RolePermission.destroy({ where: { role_id: role.id } });
      await role.destroy();
    }
    if (creator) {
      await AuditLog.destroy({ where: { actor_user_id: creator.id } });
      await creator.destroy();
    }
    if (surgeryOperator) {
      await AuditLog.destroy({ where: { actor_user_id: surgeryOperator.id } });
      await UserRole.destroy({ where: { user_id: surgeryOperator.id } });
      await surgeryOperator.destroy();
    }
    if (unprivileged) await unprivileged.destroy();
  } finally {
    await Promise.all([sequelize.close(), postgresqlSequelize.close()]);
  }
});

async function apiRequest(method, route, body, user = creator) {
  const requestId = randomUUID();
  const headers = { 'content-type': 'application/json', 'x-request-id': requestId };
  if (user) headers.authorization = `Bearer ${jwt.sign({ id: user.id }, process.env.JWT_SECRET, { expiresIn: '5m' })}`;
  const response = await fetch(`${url}${route}`, { method, headers, body: JSON.stringify(body) });
  const responseBody = response.status === 204 ? null : await response.json();
  return { status: response.status, body: responseBody, requestId };
}

const deviceRequest = (method, route, body, user) => apiRequest(method, `/devices${route}`, body, user);
const postDevice = (body, user = creator) => deviceRequest('POST', '', body, user);

async function createDeviceFixture(number, selectedModel = model) {
  const created = await postDevice({ seriesId: selectedModel.series_id, deviceModelId: selectedModel.id, number });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  return created.body.device;
}

const deleteDevice = (device) => deviceRequest('DELETE', `/${device.id}`);

async function assertDeleteBlocked(device) {
  const result = await deleteDevice(device);
  assert.equal(result.status, 409, JSON.stringify(result.body));
  assert.equal(result.body.code, 'DEVICE_IN_USE');
  assert.ok(await Device.findByPk(device.id));
  assert.equal(await AuditLog.count({ where: { request_id: result.requestId, outcome: 'SUCCESS' } }), 0);
}

async function isDeviceLockFree(device) {
  const [[row]] = await sequelize.query('SELECT IS_FREE_LOCK(:name) AS free', {
    replacements: { name: `device-ref:${device.id}` }
  });
  return Number(row.free) === 1;
}

async function waitForDeviceLockWaiter(device) {
  const deadline = Date.now() + 4000;
  const lockName = `'device-ref:${device.id}'`;
  do {
    const [processes] = await sequelize.query('SHOW FULL PROCESSLIST');
    if (processes.some(({ Info }) => Info?.includes('GET_LOCK') && Info.includes(lockName))) return;
    await delay(10);
  } while (Date.now() < deadline);
  assert.fail(`No MySQL session waited for ${lockName}`);
}

function pauseTransaction(t, db, method) {
  const reached = Promise.withResolvers();
  const resume = Promise.withResolvers();
  const queryInterface = db.getQueryInterface();
  const original = queryInterface[method];
  t.mock.method(queryInterface, method, async function (...args) {
    reached.resolve();
    await resume.promise;
    return original.apply(this, args);
  });
  return { reached: reached.promise, resume: resume.resolve };
}

test('serves the configured suffix choices to users who can create devices', async () => {
  const result = await deviceRequest('GET', '/number-suffixes');
  assert.equal(result.status, 200);
  assert.deepEqual(result.body, { suffixCodes: ['', 'MMS'] });
  assert.equal((await deviceRequest('GET', '/number-suffixes', undefined, null)).status, 401);
  assert.equal((await deviceRequest('GET', '/number-suffixes', undefined, unprivileged)).status, 403);
});

test('creates a device through the canonical contract and records one success audit', async () => {
  const { status, body, requestId } = await postDevice({ seriesId: model.series_id, deviceModelId: model.id, number: '7', suffixCode: ' mms ' });
  assert.equal(status, 201, JSON.stringify(body));
  assert.deepEqual(Object.keys(body.device).sort(), ['createdAt', 'deviceModelId', 'deviceNumber', 'hospitalId', 'id', 'seriesId', 'updatedAt'].sort());
  const row = await Device.findByPk(body.device.id, { rejectOnEmpty: true });
  assert.equal(body.device.deviceNumber, `${model.device_model}-007-MMS`);
  assert.equal(row.device_id, `${model.device_model}-007-MMS`);
  assert.equal(row.series_id, model.series_id);
  assert.equal(row.device_model_id, model.id);
  const events = await AuditLog.findAll({ where: { event_code: 'DEVICE.CREATED', request_id: requestId } });
  assert.equal(events.length, 1);
  assert.equal(events[0].outcome, 'SUCCESS');
  assert.equal(events[0].target_id, String(row.id));
});

test('rejects missing or mismatched canonical binding without persisting a device', async () => {
  const command = { seriesId: model.series_id, deviceModelId: model.id, number: 8 };
  const before = await Device.count({ where: { device_model_id: model.id } });
  for (const field of ['seriesId', 'deviceModelId']) {
    const invalid = await postDevice({ ...command, [field]: undefined });
    assert.equal(invalid.status, 400);
    assert.equal(invalid.body.code, 'INVALID_INPUT');
  }
  const denied = await postDevice({ ...command, seriesId: otherSeries.id });
  assert.equal(denied.status, 400);
  assert.equal(denied.body.code, 'DEVICE_MODEL_SERIES_MISMATCH');
  assert.equal(await Device.count({ where: { device_model_id: model.id } }), before);
});

test('rejects legacy snake_case request fields instead of accepting compatibility aliases', async () => {
  const response = await postDevice({ series_id: model.series_id, device_model_id: model.id, device_id: `${model.device_model}-08` });
  assert.equal(response.status, 400);
  assert.equal(response.body.code, 'INVALID_INPUT');
});

test('rejects unconfigured suffixes', async () => {
  const before = await Device.count({ where: { device_model_id: model.id } });
  const rejected = await postDevice({ seriesId: model.series_id, deviceModelId: model.id, number: 16, suffixCode: 'TEST' });
  assert.equal(rejected.status, 400);
  assert.equal(rejected.body.code, 'DEVICE_NUMBER_INVALID');
  assert.equal(await Device.count({ where: { device_model_id: model.id } }), before);
});

test('enforces device:create before processing the canonical request', async () => {
  const command = { seriesId: model.series_id, deviceModelId: model.id, number: 9 };
  assert.equal((await postDevice(command, null)).status, 401);
  assert.equal((await postDevice(command, unprivileged)).status, 403);
  assert.equal(await Device.count({ where: { device_id: `${model.device_model}-009` } }), 0);
});

test('concurrent creates of the same numbered device return one 201 and one 409', async () => {
  const command = { seriesId: model.series_id, deviceModelId: model.id, number: 11, suffixCode: '' };
  const results = await Promise.all([postDevice(command), postDevice(command)]);
  assert.deepEqual(results.map(result => result.status).sort(), [201, 409]);
  assert.equal(results.find(result => result.status === 409).body.code, 'DEVICE_NUMBER_DUPLICATE');
  assert.equal(await Device.count({ where: { device_model_id: model.id, device_id: `${model.device_model}-011` } }), 1);
});

test('returns the missing-model HTTP status for the canonical request', async () => {
  const missingModel = 2147483647;
  const modern = await postDevice({ seriesId: model.series_id, deviceModelId: missingModel, number: 12 });
  assert.equal(modern.status, 404);
  assert.equal(modern.body.code, 'DEVICE_MODEL_NOT_FOUND');
});

test('rolls the device back if the success audit cannot be saved', async () => {
  AuditLog.addHook('beforeCreate', 'failDeviceAudit', () => { throw new Error('test audit failure'); });
  try {
    const result = await postDevice({ seriesId: model.series_id, deviceModelId: model.id, number: 10 });
    assert.equal(result.status, 500);
    assert.equal(result.body.code, 'INTERNAL_ERROR');
    await sequelize.transaction(async (transaction) => {
      await assert.rejects(deviceMasterService.create(
        { seriesId: model.series_id, deviceModelId: model.id, number: 10 }, null, { transaction }
      ), /test audit failure/);
    });
    assert.equal(await Device.count({ where: { device_id: `${model.device_model}-010` } }), 0);
  } finally {
    AuditLog.removeHook('beforeCreate', 'failDeviceAudit');
  }
});

test('lists cross-series devices with the same number as separate rows with the correct hospital and region', async () => {
  const devices = [];
  for (const [index, selectedModel] of [model, otherModel].entries()) {
    const created = await postDevice({
      seriesId: selectedModel.series_id, deviceModelId: selectedModel.id, number: 13, hospitalId: hospitals[index].id
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    devices.push(created.body.device);
  }
  const [first, second] = devices;
  assert.equal(first.deviceNumber, second.deviceNumber);
  assert.notEqual(first.id, second.id);
  const search = encodeURIComponent(first.deviceNumber);
  const query = `?search=${search}&limit=1`;
  const rows = [];
  for (const page of [1, 2]) {
    const result = await deviceRequest('GET', `${query}&page=${page}`);
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal(result.body.total, 2);
    assert.equal(result.body.devices.length, 1);
    rows.push(result.body.devices[0]);
  }
  assert.deepEqual(rows.map(row => row.id), [second.id, first.id]);
  devices.forEach((device, index) => {
    const row = rows.find(item => item.id === device.id);
    assert.equal(row.deviceModelId, device.deviceModelId);
    assert.equal(row.seriesId, device.seriesId);
    assert.equal(row.hospitalName, hospitals[index].hospital_name_std);
    assert.equal(row.regionName, regions[index].region_name);
  });

  const hospital = hospitals[0];
  const byHospital = await deviceRequest('GET', `?${new URLSearchParams({
    search: hospital.hospital_name_std, seriesId: first.seriesId, hospitalId: hospital.id,
    countryCode: hospital.country_code, regionCode: hospital.region_code
  })}`);
  assert.equal(byHospital.status, 200);
  assert.deepEqual(byHospital.body.devices.map(row => row.id), [first.id]);
  assert.equal((await deviceRequest('GET', '?hospitalId=1.5')).status, 400);
  assert.equal((await deviceRequest('GET', query, undefined, unprivileged)).status, 403);
});

test('series and geography dictionaries return documented data and enforce their access rules', async () => {
  const series = await apiRequest('GET', '/device-series', undefined, unprivileged);
  assert.equal(series.status, 200);
  assert.deepEqual(series.body.items.find(item => item.code === 'SR')?.capabilities, {
    motionParse: true, surgeryAnalyze: true
  });
  assert.equal((await apiRequest('GET', '/device-series', undefined, null)).status, 401);
  const countryCode = countries[0].country_code;
  const countriesResponse = await apiRequest('GET', '/geo/countries');
  assert.equal(countriesResponse.status, 200);
  assert.ok(countriesResponse.body.items.some(item => item.code === countryCode));
  assert.equal((await apiRequest('GET', '/geo/countries', undefined, unprivileged)).status, 403);
  assert.equal((await apiRequest('GET', '/geo/regions')).status, 400);
  const regionsResponse = await apiRequest('GET', `/geo/regions?countryCode=${countryCode}`);
  assert.equal(regionsResponse.status, 200);
  assert.equal(regionsResponse.body.usesUndividedRegion, true);
  assert.deepEqual(regionsResponse.body.items.map(item => item.id), [regions[0].id]);
});

test('hospital suggestions filter by location and active status and only read existing data', async () => {
  const before = await Hospital.count();
  const suggest = (params, user = creator) => apiRequest('GET', `/hospitals/suggestions?${new URLSearchParams(params)}`, undefined, user);
  assert.equal((await suggest({ query: 'Hospital' }, unprivileged)).status, 403);
  assert.equal((await suggest({ query: 'H' })).status, 400);
  assert.deepEqual((await suggest({ query: '%%' })).body.items, []);
  const scoped = await suggest({ query: 'ＨＯＳＰＩＴＡＬ', countryCode: countries[0].country_code, regionId: regions[0].id });
  assert.equal(scoped.status, 200);
  assert.deepEqual(scoped.body.items.map(item => item.id), [hospitals[0].id]);
  assert.deepEqual((await suggest({ query: 'Hospital', regionId: regions[2].id })).body.items, []);
  const inactive = await suggest({ query: 'Hospital', regionId: regions[2].id, activeOnly: false });
  assert.deepEqual(inactive.body.items.map(item => item.id), [hospitals[2].id]);
  assert.equal(await Hospital.count(), before);
});

test('concurrent hospital submissions resolve to a single hospital within a region', async t => {
  const countryCode = countries[0].country_code;
  const region = await GeoRegion.create({ country_code: countryCode, region_code: '02', region_name: 'New region' });
  regions.push(region);
  t.after(async () => {
    await Hospital.destroy({ where: { region_id: region.id } });
    await sequelize.query('DELETE FROM hospital_code_counters WHERE country_code = ? AND region_code = ?', {
      replacements: [countryCode, region.region_code]
    });
  });
  const create = name => apiRequest('POST', '/hospitals/resolve-or-create', { countryCode, regionId: region.id, name });
  const results = await Promise.all([create('Hospital New'), create('Ｈｏｓｐｉｔａｌ  New')]);
  assert.deepEqual(results.map(result => result.status).sort(), [200, 201], JSON.stringify(results));
  assert.equal(results[0].body.hospital.id, results[1].body.hospital.id);
  assert.equal(await Hospital.count({ where: { region_id: region.id } }), 1);
});

test('hospital binding validates its contract and audits actual changes', async () => {
  const created = await postDevice({ seriesId: model.series_id, deviceModelId: model.id, number: 14, hospitalId: hospitals[0].id });
  assert.equal(created.status, 201);
  const device = created.body.device;
  const path = `/${device.id}`;
  assert.equal((await deviceRequest('PATCH', `${path}/hospital`, {}, unprivileged)).status, 403);
  for (const body of [{}, { hospitalId: String(hospitals[0].id) }, { hospitalId: null, unrelated: true }]) {
    const invalid = await deviceRequest('PATCH', `${path}/hospital`, body);
    assert.equal(invalid.status, 400);
    assert.equal(invalid.body.code, 'INVALID_INPUT');
    assert.equal(await AuditLog.count({ where: { request_id: invalid.requestId } }), 0);
  }
  const unchanged = await deviceRequest('PATCH', `${path}/hospital`, { hospitalId: hospitals[0].id });
  assert.equal(unchanged.status, 200);
  assert.equal(unchanged.body.device.hospitalId, hospitals[0].id);
  assert.equal(await AuditLog.count({ where: { request_id: unchanged.requestId } }), 0);
  const inactive = await deviceRequest('PATCH', `${path}/hospital`, { hospitalId: hospitals[2].id });
  assert.equal(inactive.status, 409);
  assert.equal(inactive.body.code, 'HOSPITAL_INACTIVE');
  assert.equal((await Device.findByPk(device.id)).hospital_id, hospitals[0].id);

  const changed = await deviceRequest('PATCH', `${path}/hospital`, { hospitalId: hospitals[1].id });
  const cleared = await deviceRequest('PATCH', `${path}/hospital`, { hospitalId: null });
  for (const [request, oldHospitalId, newHospitalId] of [
    [changed, hospitals[0].id, hospitals[1].id], [cleared, hospitals[1].id, null]
  ]) {
    assert.equal(request.status, 200);
    assert.equal(request.body.device.hospitalId, newHospitalId);
    const events = await AuditLog.findAll({ where: { request_id: request.requestId, event_code: 'DEVICE.HOSPITAL_CHANGED' } });
    assert.equal(events.length, 1);
    assert.equal(events[0].target_id, String(device.id));
    assert.deepEqual(events[0].details, { oldHospitalId, newHospitalId });
  }
  const stored = await Device.findByPk(device.id);
  assert.equal(stored.device_id, device.deviceNumber);
  assert.equal(stored.device_model_id, model.id);
  assert.equal(stored.series_id, model.series_id);
  assert.equal(stored.hospital_id, null);
  assert.equal(stored.hospital_code, null);
});

test('can edit a historical device without a model, without exposing its legacy key', async () => {
  const legacyKey = 'aB-cd-Ef-ab-Cd-eF';
  const inactiveHospital = hospitals[2];
  historicalDevice = await Device.unscoped().create({
    device_id: `${model.device_model}-HIST`, device_key: legacyKey,
    hospital_id: inactiveHospital.id, hospital_code: inactiveHospital.hospital_code
  });
  const path = `/${historicalDevice.id}`;
  const retained = await deviceRequest('PATCH', `${path}/hospital`, {});
  assert.equal(retained.status, 200);
  assert.equal(retained.body.device.hospitalId, inactiveHospital.id);
  assert.equal(await AuditLog.count({ where: { request_id: retained.requestId } }), 0);

  const result = await deviceRequest('PATCH', `${path}/hospital`, { hospitalId: hospitals[0].id });
  assert.equal(result.status, 200);
  assert.equal(result.body.device.hospitalId, hospitals[0].id);
  assert.equal('device_key' in result.body.device, false);
  const list = await deviceRequest('GET', `?search=${historicalDevice.device_id}`);
  assert.equal(list.status, 200);
  assert.equal(list.body.devices[0].id, historicalDevice.id);
  assert.equal('device_key' in list.body.devices[0], false);
  const stored = await Device.unscoped().findByPk(historicalDevice.id);
  assert.equal(stored.device_model_id, null);
  assert.equal(stored.device_key, legacyKey);
});

test('rolls back a hospital change when its audit fails, even if the outer transaction commits', async () => {
  const created = await postDevice({ seriesId: model.series_id, deviceModelId: model.id, number: 15, hospitalId: hospitals[0].id });
  assert.equal(created.status, 201);
  const { id } = created.body.device;
  AuditLog.addHook('beforeCreate', 'failHospitalAudit', () => { throw new Error('test hospital audit failure'); });
  try {
    const failed = await deviceRequest('PATCH', `/${id}/hospital`, { hospitalId: hospitals[1].id });
    assert.equal(failed.status, 500);
    await sequelize.transaction(async (transaction) => {
      await assert.rejects(deviceMasterService.updateHospital(id, hospitals[1].id, null, { transaction }), /test hospital audit failure/);
    });
    const persisted = await Device.findByPk(id);
    assert.equal(persisted.hospital_id, hospitals[0].id);
    assert.equal(persisted.hospital_code, hospitals[0].hospital_code);
  } finally {
    AuditLog.removeHook('beforeCreate', 'failHospitalAudit');
  }
});

test('only the internal owner of MySQL logs, motion data and feedback blocks deletion', async t => {
  if (!postgresIntegration) t.mock.method(postgresqlSequelize, 'query', async () => [[{ count: 0 }]]);
  const references = [
    [Log, { filename: 'test-device-reference.log' }],
    [MotionDataFile, { original_name: 'test-device-reference.bin', size_bytes: 924 }],
    [Feedback, { title: 'Device reference test', description: 'Device reference test' }]
  ];
  for (const [index, [Reference, values]] of references.entries()) {
    const owner = await createDeviceFixture(20 + index);
    const sameNumber = await createDeviceFixture(20 + index, otherModel);
    const reference = await Reference.create({ ...values, device_ref_id: owner.id, device_id: owner.deviceNumber });
    try {
      await assertDeleteBlocked(owner);
      assert.equal((await deleteDevice(sameNumber)).status, 204, Reference.name);
      assert.equal(await Device.findByPk(sameNumber.id), null);
      assert.equal((await Reference.findByPk(reference.id)).device_ref_id, owner.id);
    } finally {
      await reference.destroy();
    }
  }
});

test('deletion fails closed and releases the lock when either reference check fails', async t => {
  const device = await createDeviceFixture(24);
  for (const [client, method] of [[Log, 'count'], [postgresqlSequelize, 'query']]) {
    const mocked = t.mock.method(client, method, async () => { throw new Error('Reference check is unavailable'); });
    try {
      const result = await deleteDevice(device);
      assert.equal(result.status, 500);
      assert.ok(await Device.findByPk(device.id));
      assert.equal(await AuditLog.count({ where: { request_id: result.requestId, outcome: 'SUCCESS' } }), 0);
      assert.equal(await isDeviceLockFree(device), true);
    } finally {
      mocked.mock.restore();
    }
  }
});

test('surgery task HTTP listing uses the migrated table without synchronizing the model',
  { skip: !postgresIntegration }, async t => {
    const device = await createDeviceFixture(31);
    const task = await SurgeryAnalysisTaskMeta.create({
      queue_job_id: randomUUID(), device_ref_id: device.id, device_id: device.deviceNumber
    });
    t.after(() => task.destroy());

    const sync = t.mock.method(SurgeryAnalysisTaskMeta, 'sync', () => {
      assert.fail('HTTP requests must not synchronize the database schema');
    });
    const response = await apiRequest('GET', '/surgery-statistics/tasks', undefined, surgeryOperator);
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.ok(response.body.data.some(item => item.id === task.queue_job_id));
    assert.equal(sync.mock.callCount(), 0);
  });

test('PostgreSQL references block deletion only for their internal device owner',
  { skip: !postgresIntegration }, async t => {
    const owner = await createDeviceFixture(25);
    const sameNumber = await createDeviceFixture(25, otherModel);
    const surgery = await Surgery.create({
      surgery_id: `${owner.deviceNumber}-202401010000`, device_ref_id: owner.id, device_id: owner.deviceNumber
    });
    t.after(async () => { await Surgery.destroy({ where: { id: surgery.id } }); });
    const task = await SurgeryAnalysisTaskMeta.create({ queue_job_id: randomUUID(), device_id: owner.deviceNumber.toLowerCase() });
    t.after(() => task.destroy());

    assert.equal((await deleteDevice(sameNumber)).status, 204);
    await assertDeleteBlocked(owner);
    await surgery.destroy();
    assert.equal((await deleteDevice(owner)).status, 204);
    assert.ok(await SurgeryAnalysisTaskMeta.findByPk(task.id));
  });

for (const rollback of [false, true]) {
  const ending = rollback ? 'rollback' : 'commit';
  test(`deletion waits for surgery export to ${ending}`,
    { skip: !postgresIntegration, timeout: 12000 }, async t => {
      const owner = await createDeviceFixture(rollback ? 27 : 26);
      const surgeryId = `${owner.deviceNumber}-202401020000`;
      t.after(() => Surgery.destroy({ where: { surgery_id: surgeryId } }));
      if (rollback) {
        Surgery.addHook('afterCreate', 'failSurgeryExport', () => { throw new Error('test surgery export failure'); });
        t.after(() => Surgery.removeHook('afterCreate', 'failSurgeryExport'));
      }
      const pause = pauseTransaction(t, postgresqlSequelize, `${ending}Transaction`);
      const write = apiRequest('POST', '/surgery-statistics/export-single', { surgery_id: surgeryId, device_id: owner.deviceNumber }, surgeryOperator);
      let deletion;
      try {
        await Promise.race([pause.reached, write.then(() => assert.fail('write finished before its transaction'))]);
        assert.equal(await isDeviceLockFree(owner), false);
        deletion = deleteDevice(owner);
        await waitForDeviceLockWaiter(owner);
      } finally {
        pause.resume();
        await Promise.all([write, deletion]);
      }
      const exported = await write;
      assert.equal(exported.status, 200, JSON.stringify(exported.body));
      assert.equal(Boolean(exported.body.data.postgresql_id), !rollback);
      const result = await deletion;
      assert.equal(result.status, rollback ? 204 : 409, JSON.stringify(result.body));
      if (!rollback) assert.equal(result.body.code, 'DEVICE_IN_USE');
      assert.equal(Boolean(await Device.findByPk(owner.id)), !rollback);
      const saved = await Surgery.findOne({ where: { surgery_id: surgeryId } });
      assert.equal(saved ? Number(saved.device_ref_id) : null, rollback ? null : owner.id);
      assert.equal(await isDeviceLockFree(owner), true);
    });

  test(`a pending surgery export waits for device deletion to ${ending} and rechecks the internal ID`,
    { skip: !postgresIntegration, timeout: 12000 }, async t => {
      const owner = await createDeviceFixture(rollback ? 29 : 28);
      const sameNumber = await createDeviceFixture(rollback ? 29 : 28, otherModel);
      const surgeryId = `${owner.deviceNumber}-202401030000`;
      const existing = await Surgery.create({
        surgery_id: surgeryId, device_id: sameNumber.deviceNumber, device_ref_id: sameNumber.id
      });
      t.after(() => existing.destroy());
      const pending = await SurgeryExportPending.create({
        surgery_id: surgeryId,
        existing_postgresql_id: existing.id,
        new_data: { postgresqlData: { surgery_id: surgeryId, device_ref_id: owner.id, device_id: owner.deviceNumber } }
      });
      if (rollback) {
        AuditLog.addHook('beforeCreate', 'failDeviceDeleteAudit', () => { throw new Error('test audit failure'); });
        t.after(() => AuditLog.removeHook('beforeCreate', 'failDeviceDeleteAudit'));
      }
      const pause = pauseTransaction(t, sequelize, `${ending}Transaction`);
      const deletion = deleteDevice(owner);
      let write;
      try {
        await Promise.race([pause.reached, deletion.then(() => assert.fail('delete finished before its transaction'))]);
        assert.equal(await isDeviceLockFree(owner), false);
        write = apiRequest('POST', `/surgery-statistics/pending-exports/${pending.id}/resolve`, { action: 'override' }, surgeryOperator);
        await waitForDeviceLockWaiter(owner);
      } finally {
        pause.resume();
        await Promise.all([deletion, write]);
      }
      const result = await deletion;
      assert.equal(result.status, rollback ? 500 : 204, JSON.stringify(result.body));
      assert.equal(Boolean(await Device.findByPk(owner.id)), rollback);
      assert.ok(await Device.findByPk(sameNumber.id));
      const exported = await write;
      assert.equal(exported.status, rollback ? 200 : 500, JSON.stringify(exported.body));
      assert.equal(Boolean(await SurgeryExportPending.findByPk(pending.id)), !rollback);
      const saved = await existing.reload();
      assert.equal(Number(saved.device_ref_id), rollback ? owner.id : sameNumber.id);
      assert.equal(await AuditLog.count({ where: { request_id: result.requestId, outcome: 'SUCCESS' } }), rollback ? 0 : 1);
      assert.equal(await isDeviceLockFree(owner), true);
    });
}

test('queue metadata keeps the source device ID and cannot be recreated after deletion',
  { skip: !postgresIntegration }, async t => {
    const { surgeryAnalysisQueue } = require('../../src/config/queue');
    const owner = await createDeviceFixture(30, otherModel);
    const log = await Log.create({ filename: 'task-device-reference.log', device_ref_id: owner.id, device_id: owner.deviceNumber });
    t.after(() => log.destroy());
    const taskId = randomUUID();
    t.after(() => SurgeryAnalysisTaskMeta.destroy({ where: { queue_job_id: taskId } }));
    const job = { id: taskId, timestamp: Date.now(), getState: async () => 'waiting', progress: () => 0 };
    t.mock.method(surgeryAnalysisQueue, 'add', async (_name, data) => {
      job.data = data;
      return job;
    });
    t.mock.method(surgeryAnalysisQueue, 'getJob', async id => id === taskId ? job : null);

    const queued = await apiRequest('POST', '/surgery-statistics/analyze-by-log-ids', { logIds: [log.id] }, surgeryOperator);
    assert.equal(queued.status, 200, JSON.stringify(queued.body));
    assert.equal(queued.body.taskId, taskId);
    assert.equal(job.data.deviceRefId, owner.id);
    const meta = await SurgeryAnalysisTaskMeta.findOne({ where: { queue_job_id: taskId }, rejectOnEmpty: true });
    assert.equal(Number(meta.device_ref_id), owner.id);

    const sameNumber = await createDeviceFixture(30);
    await log.destroy();
    await assertDeleteBlocked(owner);
    await meta.destroy();
    assert.equal((await deleteDevice(owner)).status, 204);
    const status = await apiRequest('GET', `/surgery-statistics/task/${taskId}`, undefined, surgeryOperator);
    assert.equal(status.status, 200, JSON.stringify(status.body));
    assert.equal(status.body.data.status, 'queued');
    assert.equal(await SurgeryAnalysisTaskMeta.count({ where: { queue_job_id: taskId } }), 0);
    assert.ok(await Device.findByPk(sameNumber.id));
  });
