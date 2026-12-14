'use strict';

require('../../src/testing/loadTestEnvironment');
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const workerIntegration = process.env.DEVICE_KEY_WORKER_INTEGRATION === 'true';
const temp = require('node:fs').mkdtempSync(path.join(os.tmpdir(), 'device-key-upload-'));
if (workerIntegration) {
  // Bull workers consume the whole queue. Run only against a dedicated test DB.
  assert.equal(process.env.CLICKHOUSE_DB, 'logtool_test');
  assert.ok(Number(process.env.REDIS_DB) > 0 && process.env.REDIS_PORT && process.env.CLICKHOUSE_HOST);
  process.env.LOG_UPLOAD_DIR = path.join(temp, 'logs');
  process.env.AGENT_ASSET_LOCAL_DIR = path.join(temp, 'assets');
  process.env.AGENT_SCAN_WORKSPACE_ROOT = path.join(temp, 'scans');
}
const jwt = require('jsonwebtoken');
const { createApp } = require('../../src/createApp');
const { postgresqlSequelize } = require('../../src/config/postgresql');
const { sequelize } = require('../../src/models');
const { defineAssociations } = require('../../src/models/associations');
const Device = require('../../src/models/device');
const DeviceKey = require('../../src/models/deviceKey');
const DeviceModel = require('../../src/models/device_model_dict');
const DeviceSeries = require('../../src/models/device_series_dict');
const Log = require('../../src/models/log');
const AuditLog = require('../../src/models/audit_log');
const User = require('../../src/models/user');
const Role = require('../../src/models/role');
const Permission = require('../../src/models/permission');
const RolePermission = require('../../src/models/role_permission');
const UserRole = require('../../src/models/user_role');
const keys = require('../../src/services/deviceKeyService');
const { normalizeMacAddress } = require('../../src/utils/deviceKeyFormat');
const { createLogUploadJob } = require('../../src/services/logUploadService');
const { resolveAttachmentUploadPreparation } = require('../../src/services/attachmentUploadPreparationResolver');
const { mergeAttachmentStatus } = require('../../src/services/attachmentStatusStateService');

const tag = randomBytes(4).toString('hex').toUpperCase();
const models = [], users = [], roles = [], devices = [];
const firstHour = '2024-03-08 10:00:00', handover = '2024-03-08 11:00:00';
const file1 = '202403081059_log.medbot', file2 = '2024030811_log.medbot';
let server, base, editor, reader, uploader;

async function userWith(code, ...otherPermissions) {
  const user = await User.create({ username: `${code.replace(':', '_')}_${tag}` });
  users.push(user.id);
  const now = new Date();
  const role = await Role.create({ code: `key_${user.id}_${tag}`, name: code, name_zh: code, name_en: code, created_at: now, updated_at: now });
  roles.push(role.id);
  for (const permission of [code, ...otherPermissions]) {
    const perm = await Permission.findOne({ where: { code: permission } });
    assert.ok(perm, `Migration must seed permission ${permission}`);
    await RolePermission.create({ role_id: role.id, permission_id: perm.id, created_at: now });
  }
  await UserRole.create({ user_id: user.id, role_id: role.id, created_at: now });
  return user;
}

test.before(async () => {
  defineAssociations();
  for (const code of ['SA', 'SR']) {
    const series = await DeviceSeries.findOne({ where: { series_code: code }, rejectOnEmpty: true });
    models.push(await DeviceModel.create({ device_model: `K${code}${tag}`, series_id: series.id, is_active: true }));
  }
  editor = await userWith('device:update');
  reader = await userWith('device:read');
  uploader = await userWith('log:upload');
  const app = createApp({ testMode: true });
  if (workerIntegration) app.use('/api/logs', require('../../src/routes/logs'));
  await new Promise(resolve => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}/api`;
});

test.after(async () => {
  try {
    if (server) await new Promise(resolve => server.close(resolve));
    if (temp) await fs.rm(temp, { recursive: true, force: true });
    await Log.destroy({ where: { device_ref_id: devices } });
    await DeviceKey.destroy({ where: { device_ref_id: devices } });
    await Device.destroy({ where: { id: devices } });
    await DeviceModel.destroy({ where: { id: models.map(m => m.id) } });
    await AuditLog.destroy({ where: { actor_user_id: users } });
    if (workerIntegration) await require('../../src/models/operation_log').destroy({ where: { user_id: users } });
    await UserRole.destroy({ where: { role_id: roles } });
    await RolePermission.destroy({ where: { role_id: roles } });
    await Role.destroy({ where: { id: roles } });
    await User.destroy({ where: { id: users } });
  } finally { await sequelize.close(); }
});

const newKey = () => randomBytes(6).toString('hex').match(/../g).join('-');
async function owner(number, model = models[0]) {
  const row = await Device.create({ device_id: `K${tag}-${number}`, device_model_id: model.id, series_id: model.series_id });
  devices.push(row.id);
  return row;
}
async function request(method, route, body, user) {
  const requestId = randomUUID();
  const headers = { 'content-type': 'application/json', 'x-request-id': requestId };
  if (user) headers.authorization = `Bearer ${jwt.sign({ id: user.id }, process.env.JWT_SECRET, { expiresIn: '5m' })}`;
  const res = await fetch(`${base}${route}`, { method, headers, body: JSON.stringify(body) });
  return { status: res.status, data: res.status === 204 ? null : await res.json(), requestId };
}
const add = (device, keyValue, validFrom = firstHour, validTo = null) =>
  request('POST', `/devices/${device.id}/keys`, { keyValue, validFrom, validTo }, editor);
const lookup = (key, at) => request('POST', '/device-key-lookups', { key, at }, reader);

test('normalizes writes; two concurrent first allocations have exactly one owner', async () => {
  const a = await owner(1), b = await owner(1, models[1]), key = newKey();
  const outcomes = await Promise.all([add(a, key), add(b, normalizeMacAddress(key))]);
  assert.deepEqual(outcomes.map(r => r.status).sort(), [201, 409]);
  assert.equal(outcomes.find(r => r.status === 409).data.conflictScope, 'otherDevice');
  const row = await DeviceKey.findOne({ where: { key_value: normalizeMacAddress(key) }, rejectOnEmpty: true });
  assert.equal(row.key_value, normalizeMacAddress(key));
  assert.equal(await DeviceKey.count({ where: { device_ref_id: [a.id, b.id] } }), 1);
  assert.equal((await lookup(key, firstHour)).data.device.deviceId, row.device_ref_id);
});

test('device deletion is blocked only for the owner of a key', async t => {
  // The default integration environment provisions MySQL but not PostgreSQL.
  t.mock.method(postgresqlSequelize, 'query', async () => [[{ count: 0 }]]);
  const columns = await sequelize.getQueryInterface().describeTable('device_keys');
  assert.equal(Object.hasOwn(columns, 'device_id'), false);
  assert.equal(columns.device_ref_id.allowNull, false);

  const a = await owner(12), b = await owner(12, models[1]);
  const deleter = await userWith('device:delete');
  const key = newKey();
  assert.equal((await add(a, key)).status, 201);
  const blocked = await request('DELETE', `/devices/${a.id}`, undefined, deleter);
  assert.equal(blocked.status, 409);
  assert.equal(blocked.data.code, 'DEVICE_IN_USE');
  assert.equal((await request('DELETE', `/devices/${b.id}`, undefined, deleter)).status, 204);
  assert.equal(await Device.findByPk(b.id), null);
  assert.equal((await lookup(key, firstHour)).data.device.deviceId, a.id);
});

test('handover, default current hour and mixed file batches retain the cross-series internal identity', async () => {
  const a = await owner(2), b = await owner(2, models[1]), key = newKey();
  assert.equal((await add(a, key, firstHour, handover)).status, 201);
  assert.equal((await add(b, normalizeMacAddress(key), handover)).status, 201);
  const old = await lookup(normalizeMacAddress(key), '2024-03-08 10:59:59');
  assert.equal(old.data.device.deviceId, a.id);
  assert.equal(old.data.device.seriesCode, 'SA');
  assert.equal((await lookup(key, handover)).data.device.deviceId, b.id);
  const current = await lookup(key);
  assert.equal(current.data.device.deviceId, b.id);
  const event = await AuditLog.findOne({ where: { request_id: current.requestId }, rejectOnEmpty: true });
  assert.deepEqual(event.details, { matched: true, atProvided: false });
  assert.equal(event.target_id, String(b.id));
  const noHit = await lookup(key, '2024-03-07');
  assert.equal(noHit.status, 404);
  assert.equal(noHit.data.code, 'DEVICE_KEY_NOT_FOUND');
  assert.deepEqual((await AuditLog.findOne({ where: { request_id: noHit.requestId } })).details, { matched: false, atProvided: true });
  const byName = (fileNames) => request('POST', '/logs/auto-fill/device-id', { key, fileNames }, uploader);
  assert.deepEqual((await byName([file1])).data, { deviceNumber: a.device_id, seriesId: a.series_id, deviceModelId: a.device_model_id });
  const mixed = await byName([file1, file2]);
  assert.deepEqual(mixed.data, { deviceNumber: null, seriesId: null, deviceModelId: null });
  assert.equal(await AuditLog.count({ where: { request_id: mixed.requestId } }), 1);
  assert.equal((await byName(['2024023010_log.medbot'])).status, 400);
  const available = (fileNames) => request('POST', '/logs/auto-fill/key', { deviceNumber: a.device_id, seriesId: a.series_id, fileNames }, uploader);
  assert.deepEqual((await available([file1])).data, { available: true });
  assert.deepEqual((await available([file1, file2])).data, { available: false });
  const keysPage = await request('GET', `/devices/${a.id}/keys`, undefined, reader);
  assert.equal(keysPage.status, 200);
  assert.equal(keysPage.data.keys.length, 1);
  const ambiguous = await resolveAttachmentUploadPreparation({ files: [file1, file2].map(name => ({ originalName: name, sourceFilePath: name })), explicitDecryptKey: key });
  assert.equal(ambiguous.uploadPreparation.resolvedDeviceRefId, null);
  assert.equal(ambiguous.uploadPreparation.canUpload, false);
  assert.ok(!JSON.stringify(ambiguous).includes(key));
});

test('conflicting edits leave the original record intact; a different spelling does not split its interval', async () => {
  const a = await owner(3), b = await owner(4), key = `aB-${newKey().slice(3)}`, otherKey = newKey();
  const created = await add(a, key);
  const id = created.data.key.id;
  const edit = body => request('PATCH', `/devices/${a.id}/keys/${id}`, body, editor);
  assert.equal((await add(b, otherKey)).status, 201);
  const before = (await DeviceKey.findByPk(id)).toJSON();
  const rejected = await edit({ keyValue: otherKey, description: 'must not persist' });
  assert.equal(rejected.status, 409);
  assert.equal(rejected.data.conflictScope, 'otherDevice');
  assert.deepEqual((await DeviceKey.findByPk(id)).toJSON(), before);
  assert.equal((await add(a, newKey())).data.conflictScope, 'sameDevice');
  assert.equal((await edit({ keyValue: 'bad' })).data.code, 'DEVICE_KEY_INVALID');
  assert.equal((await edit({ validTo: firstHour })).data.code, 'INVALID_INPUT');
  const update = await edit({ keyValue: key.toLowerCase(), description: key });
  assert.equal(update.status, 200);
  const page = await request('GET', `/devices/${a.id}/keys?page=1&limit=1`, undefined, reader);
  assert.equal(page.data.total, 1);
  const event = await AuditLog.findOne({ where: { request_id: update.requestId } });
  assert.deepEqual(event.details, { internalDeviceId: a.id, validFrom: before.valid_from_date.toISOString(), validTo: null, descriptionChanged: true });
  assert.equal(event.target_id, String(id));
  assert.equal(event.actor_user_id, editor.id);
  for (const result of [update.data, page.data, event.toJSON()]) {
    for (const spelling of [key, normalizeMacAddress(key)]) assert.ok(!JSON.stringify(result).includes(spelling));
  }
  assert.equal(page.data.keys[0].maskedKey, '**:**:**:**:**:**');
  assert.equal(await keys.getKeyForDeviceAndDate(a.device_id, firstHour, a.id), normalizeMacAddress(key));
  const unchanged = await keys.writebackUserKeyFromUpload({ deviceId: a.device_id, deviceRefId: a.id, keyValue: key, logTime: handover });
  assert.equal(unchanged.id, id);
  assert.equal(unchanged.valid_to_date, null);
  assert.equal(await DeviceKey.count({ where: { device_ref_id: a.id } }), 1);
  assert.equal((await request('DELETE', `/devices/${b.id}/keys/${id}`, undefined, editor)).status, 404);
  const removed = await request('DELETE', `/devices/${a.id}/keys/${id}`, undefined, editor);
  assert.equal(removed.status, 204);
  assert.equal(await AuditLog.count({ where: { request_id: removed.requestId, event_code: 'DEVICE_KEY.DELETED' } }), 1);
});

test('device maintenance, independent lookup and upload completion enforce distinct permissions', async () => {
  const route = '/devices/1/keys';
  for (const [method, url, body, deniedUser] of [
    ['GET', route, undefined, uploader], ['POST', route, {}, reader],
    ['PATCH', `${route}/1`, {}, reader], ['DELETE', `${route}/1`, undefined, reader],
    ['POST', '/device-key-lookups', {}, uploader], ['POST', '/logs/auto-fill/key', {}, reader],
    ['POST', '/logs/auto-fill/device-id', {}, reader], ['GET', '/logs/auto-fill/device-model', undefined, reader]
  ]) {
    assert.equal((await request(method, url, body, null)).status, 401);
    assert.equal((await request(method, url, body, deniedUser)).status, 403);
  }
});

test('CSV replacement, a failed upload split and failed success audit all roll back', async () => {
  const a = await owner(5), b = await owner(6), key = newKey(), assigned = newKey();
  const created = await add(a, key);
  assert.equal((await add(b, assigned)).status, 201);
  const id = created.data.key.id;
  const before = (await DeviceKey.findByPk(id)).toJSON();
  const options = { deviceId: a.device_id, deviceRefId: a.id, logTime: handover, keyValue: assigned };
  await assert.rejects(keys.writebackUserKeyFromUpload(options), { conflictScope: 'otherDevice' });
  await assert.rejects(keys.importDeviceKeys(a.id, [{ key_value: assigned, valid_from_date: firstHour }], true), { conflictScope: 'otherDevice' });
  AuditLog.addHook('beforeCreate', 'failKeyAudit', () => { throw new Error('audit unavailable'); });
  try {
    const failed = await request('PATCH', `/devices/${a.id}/keys/${id}`, { validTo: handover }, editor);
    assert.equal(failed.status, 500);
  } finally { AuditLog.removeHook('beforeCreate', 'failKeyAudit'); }
  assert.deepEqual((await DeviceKey.findByPk(id)).toJSON(), before);
  assert.equal(await DeviceKey.count({ where: { device_ref_id: a.id } }), 1);
});

test('legacy inconsistent data is reported as ambiguous and never resolved by picking a row', async () => {
  const a = await owner(7), b = await owner(8), key = newKey();
  await add(a, key);
  await DeviceKey.create({ device_ref_id: b.id, key_value: normalizeMacAddress(key), valid_from_date: keys.floorToHour(firstHour) });
  const result = await lookup(key, firstHour);
  assert.equal(result.status, 409);
  assert.equal(result.data.code, 'DEVICE_KEY_AMBIGUOUS');
  const event = await AuditLog.findOne({ where: { request_id: result.requestId } });
  assert.equal(event.reason_code, 'DEVICE_KEY_AMBIGUOUS');
  assert.equal(event.target_id, null);
});

test('Agent preparation, merged filenames and upload jobs resolve rotated DB keys per file without publishing either key', async () => {
  const a = await owner(9), b = await owner(10), key1 = newKey(), key2 = newKey();
  await add(a, key1);
  await keys.writebackUserKeyFromUpload({ deviceId: a.device_id, deviceRefId: a.id, keyValue: key2, logTime: handover,
    auditContext: { actor: { type: 'USER', userId: uploader.id } } });
  assert.equal((await DeviceKey.findOne({ where: { device_ref_id: a.id, key_value: normalizeMacAddress(key1) } })).valid_to_date.getTime(), +keys.floorToHour(handover));
  const jobs = [];
  const queues = { getQueueBySource: () => ({ add: async (_, data) => { jobs.push(data); return { id: jobs.length }; } }) };
  const files = [file1, file2].map(originalName => ({ originalName, deviceIdHint: a.device_id,
    attachmentAssetId: 'same-archive', sourceFilePath: path.join(temp, originalName) }));
  const states = await Promise.all(files.map(file => resolveAttachmentUploadPreparation({ files: [file], explicitDeviceRefId: a.id })));
  const merged = await mergeAttachmentStatus(...states);
  assert.equal(merged.uploadPreparation.files.length, 2);
  assert.equal(merged.uploadPreparation.resolvedDeviceRefId, a.id);
  assert.equal(merged.uploadPreparation.canUpload, true);
  for (const file of merged.uploadPreparation.files) {
    await fs.writeFile(file.sourceFilePath, 'test input');
    const decryptKey = file.originalName === file1 ? key1 : null;
    const job = await createLogUploadJob({ ...file, deviceId: a.device_id, deviceRefId: a.id,
      seriesId: a.series_id, source: 'agent-upload', decryptKey }, queues);
    assert.ok(!JSON.stringify(job).includes(jobs.at(-1).dbKey));
  }
  assert.deepEqual(jobs.map(job => job.dbKey), [key1, key2].map(normalizeMacAddress));
  assert.deepEqual(jobs.map(job => job.userKey), [normalizeMacAddress(key1), null]);
  assert.ok(jobs.every(job => job.deviceRefId === a.id));
  assert.ok(!JSON.stringify(merged).includes(jobs[0].dbKey));
  const different = await resolveAttachmentUploadPreparation({ files: [{ ...files[1], deviceIdHint: b.device_id }], explicitDeviceRefId: b.id });
  assert.equal((await mergeAttachmentStatus(states[0], different)).uploadPreparation.resolvedDeviceRefId, null);
});

test('device and upload tools require the same permissions to list and execute on web and DingTalk', async () => {
  const { buildFunctionToolsFromRegistry } = require('../../src/agentization/tools/toolSchemaBuilder');
  const { createLogtoolToolGateway } = require('../../src/agentization/tools/logtoolToolGateway');
  const gateway = createLogtoolToolGateway();
  const key = newKey();
  for (const channel of ['web', 'dingtalk']) {
    for (const [toolName, permission, args] of [
      ['device_context_lookup', 'device:read', { queryType: 'decrypt_key', decryptKey: key }],
      ['start_log_upload', 'log:upload', { queryType: 'decrypt_key', decryptKey: key, originalNames: [file1] }]
    ]) {
      for (const permissions of [undefined, [], ['unrelated'], [permission], ['*']]) {
        const allowed = Boolean(permissions?.includes(permission) || permissions?.includes('*'));
        const { toolNames } = buildFunctionToolsFromRegistry({ channelType: channel, userPermissions: permissions });
        assert.equal(toolNames.includes(toolName), allowed);
        const result = await gateway.invokeFromToolCall({ toolCall: { toolName, arguments: args },
          request: { channel: { type: channel }, user: { id: reader.id }, context: { userPermissions: permissions } } });
        assert.equal(result.debugMeta.toolResult?.error?.code === 'TOOL_PERMISSION_DENIED', !allowed);
        assert.ok(!JSON.stringify(result).includes(key));
      }
    }
  }
});

async function verifyDownloadAndExports(logs, user) {
  const { csvExportQueue, logProcessingQueue } = require('../../src/config/queue');
  const { promisify } = require('node:util');
  const { once } = require('node:events');
  const { text } = require('node:stream/consumers');
  const headers = { authorization: `Bearer ${jwt.sign({ id: user.id }, process.env.JWT_SECRET)}`, 'accept-language': 'en' };
  async function get(route) {
    const response = await fetch(`${base}${route}`, { headers });
    assert.equal(response.status, 200, route);
    return response;
  }
  const ids = logs.map(log => log.id);
  const downloads = [];
  for (const [i, log] of logs.entries()) {
    const param = i === 0 ? '17' : '7';
    const marker = i === 0 ? 'SA-test-explanation' : 'SR-test-explanation';
    const { entries } = await (await get(`/logs/${log.id}/entries`)).json();
    assert.equal(entries.length, 1);
    assert.equal(entries[0].log_id, log.id);
    assert.deepEqual([entries[0].error_code, entries[0].param1, entries[0].param2, entries[0].param3, entries[0].param4],
      ['100310e', param, '-32', '1024', '0']);
    assert.ok(entries[0].explanation.includes(marker));
    const content = await (await get(`/logs/${log.id}/download`)).text();
    assert.ok(content.includes(`100310e ${param} -32 1024 0 ${entries[0].explanation}`));
    downloads.push(content);
  }
  const csvTask = await (await get(`/logs/entries/export?log_ids=${ids.join(',')}`)).json();
  await (await csvExportQueue.getJob(csvTask.taskId)).finished();
  const csv = await (await get(`/logs/entries/export/${csvTask.taskId}/result`)).text();
  const [, ...lines] = csv.trim().split('\n');
  assert.equal(lines.length, 2);
  assert.ok(lines.every(line => line.startsWith(`"${file2}",`)));
  assert.match(lines[0], /"100310e","17","-32","1024","0",.*SA-test-explanation/);
  assert.match(lines[1], /"100310e","7","-32","1024","0",.*SR-test-explanation/);

  const response = await fetch(`${base}/logs/batch/download`, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ logIds: ids }) });
  assert.equal(response.status, 200);
  const { taskId } = await response.json();
  await (await logProcessingQueue.getJob(taskId)).finished();
  const archive = Buffer.from(await (await get(`/logs/batch/download/${taskId}/result`)).arrayBuffer());
  const zip = await promisify(require('yauzl').fromBuffer)(archive, { lazyEntries: true });
  const contents = new Map();
  try {
    assert.equal(zip.entryCount, 2);
    for (let i = 0; i < zip.entryCount; i++) {
      const next = once(zip, 'entry');
      zip.readEntry();
      const [entry] = await next;
      const stream = await promisify(zip.openReadStream.bind(zip))(entry);
      contents.set(entry.fileName, await text(stream));
    }
  } finally { zip.close(); }
  assert.equal(contents.size, 2);
  const name = file2.replace('.medbot', '_decrypted.txt');
  assert.deepEqual([...contents], [[`${logs[0].device_id}/${name}`, downloads[0]], [`${logs[1].device_id}/${ids[1]}/${name}`, downloads[1]]]);
}

test('HTTP upload and the Agent tool decrypt across a handover; downloads, reparse and deletion isolate same-name files',
  { skip: !workerIntegration, timeout: 60000 }, async t => {
    const { scanAttachmentsForMessage } = require('../../src/services/attachmentScanService');
    const { createLogtoolToolGateway } = require('../../src/agentization/tools/logtoolToolGateway');
    const { realtimeProcessingQueue: queue, logProcessingQueue } = require('../../src/config/queue');
    const { getClickHouseClient } = require('../../src/config/clickhouse');
    const client = getClickHouseClient();
    const a = await owner(11), b = await owner(11, models[1]);
    const observer = await userWith('log:download', 'log:read_all');
    const ErrorCode = require('../../src/models/error_code');
    const I18nErrorCode = require('../../src/models/i18n_error_code');
    for (const [device, series] of [[a, 'SA'], [b, 'SR']]) {
      const error = await ErrorCode.create({ series_id: device.series_id, subsystem: '1', code: '0X310E' });
      t.after(() => error.destroy());
      await I18nErrorCode.create({ error_code_id: error.id, lang: 'zh', explanation: `${series}-test-explanation` });
    }
    const mixed = 'aB-cd-Ef-ab-Cd-eF', rotated = '1A:2b:3C:4d:5E:6f';
    const ciphertext = 'DT#2024-03-08-10:20:30 94a6e795 45414345 babebca2 45414742 A16D768E';
    const secondCiphertext = 'DT#2024-03-08-10:20:30 91a0e795 36343555 c9cbcaa4 36343144 A16D768E';
    assert.equal((await add(a, mixed, firstHour, handover)).status, 201);
    assert.equal((await add(a, rotated, handover)).status, 201);
    assert.equal((await add(b, mixed, handover)).status, 201);

    const form = new FormData();
    form.append('file', new Blob([ciphertext]), file1);
    form.append('file', new Blob([secondCiphertext]), file2);
    const response = await fetch(`${base}/logs/upload`, { method: 'POST', body: form, headers: {
      authorization: `Bearer ${jwt.sign({ id: uploader.id }, process.env.JWT_SECRET)}`,
      'x-series-id': String(a.series_id), 'x-device-id': a.device_id, 'x-device-model-id': String(a.device_model_id)
    } });
    assert.equal(response.status, 200);
    const uploaded = await response.json();
    assert.deepEqual(uploaded.logs.map(row => row.device_ref_id), [a.id, a.id]);
    assert.ok(uploaded.logs.every(row => !Object.hasOwn(row, 'key_id')));

    const request = { user: { id: uploader.id }, channel: { type: 'dingtalk' }, requestId: randomUUID() };
    const scan = async (name, contents) => {
      const storedName = randomUUID();
      const dir = require('../../src/config/agentAssetStorage').ensureTempDir();
      await fs.writeFile(path.join(dir, storedName), contents);
      return scanAttachmentsForMessage({ ...request, message: { attachments: [{ originalName: name, storedName }] } });
    };
    const hint = await scan('systeminfo.txt', `MAC: ${mixed}`);
    const files = await scan(file2, ciphertext);
    const status = await mergeAttachmentStatus(hint, files, { actor: { type: 'USER', userId: uploader.id } });
    assert.equal(status.uploadPreparation.resolvedDeviceRefId, b.id);
    assert.equal(status.uploadPreparation.canUpload, true);
    assert.ok(!JSON.stringify(status).includes(normalizeMacAddress(mixed)));
    const submitted = await createLogtoolToolGateway().invokeFromToolCall({
      toolCall: { toolName: 'start_log_upload', arguments: { queryType: 'device_id', deviceId: b.device_id, originalNames: [file2] } },
      request: { ...request, context: { attachmentStatus: status, userPermissions: ['log:upload'] } }
    });
    assert.equal(submitted.delivery, 'deferred', submitted.debugMeta?.toolResult?.error?.message);
    const other = await Log.findOne({ where: { device_ref_id: b.id, original_name: file2 }, rejectOnEmpty: true });
    const ids = [...uploaded.logs.map(row => row.id), other.id];
    const jobs = await queue.getWaiting();
    assert.deepEqual(jobs.map(job => job.data.logId).sort((x, y) => x - y), ids);
    const finished = Promise.all(jobs.map(job => job.finished()));
    require('../../src/workers/queueProcessor');
    await finished;
    await client.command({ query: 'SYSTEM FLUSH ASYNC INSERT QUEUE' });
    const result = await client.query({ query: `SELECT log_id, error_code, param1, param2, param3, param4 FROM log_entries
      WHERE log_id IN {ids:Array(UInt32)} AND version = 1 ORDER BY log_id`, query_params: { ids }, format: 'JSONEachRow' });
    const expectedParams = ['7', '17', '7'];
    assert.deepEqual(await result.json(), ids.map((id, index) => ({ log_id: id, error_code: '100310e',
      param1: expectedParams[index], param2: '-32', param3: '1024', param4: '0' })));
    const logs = await Log.findAll({ where: { id: ids }, order: [['id', 'ASC']] });
    assert.deepEqual(logs.map(log => log.key_id), [mixed, rotated, mixed].map(normalizeMacAddress));
    assert.equal(new Set(logs.map(log => log.decrypted_path)).size, 3);
    for (const [i, log] of logs.entries()) {
      assert.equal(log.status, 'parsed');
      assert.ok((await fs.readFile(log.decrypted_path, 'utf8')).includes(`100310e ${expectedParams[i]} -32 1024 0`));
    }

    const [, sameNameA, sameNameB] = logs;
    await verifyDownloadAndExports([sameNameA, sameNameB], observer);
    const survivingContent = await fs.readFile(sameNameB.decrypted_path, 'utf8');
    const reparseJob = await logProcessingQueue.add('batch-reparse', { logIds: [sameNameA.id] });
    assert.equal((await reparseJob.finished()).succeeded, 1);
    const { reparseSingleLog, processSingleDelete } = require('../../src/workers/batchProcessor');
    assert.equal((await reparseSingleLog({ data: { logId: sameNameB.id } })).updatedEntries, 1);
    assert.ok((await fs.readFile(sameNameA.decrypted_path, 'utf8')).includes('100310e 17 -32 1024 0'));
    assert.equal(await fs.readFile(sameNameB.decrypted_path, 'utf8'), survivingContent);
    assert.equal((await processSingleDelete({ data: { logId: sameNameA.id } })).success, true);
    await assert.rejects(fs.access(sameNameA.decrypted_path), { code: 'ENOENT' });
    assert.equal(await fs.readFile(sameNameB.decrypted_path, 'utf8'), survivingContent);

    // Historical rows may still share a path until their first reparse.
    await logs[0].update({ decrypted_path: sameNameB.decrypted_path });
    await processSingleDelete({ data: { logId: logs[0].id } });
    assert.equal(await fs.readFile(sameNameB.decrypted_path, 'utf8'), survivingContent);
    await processSingleDelete({ data: { logId: sameNameB.id } });
    await assert.rejects(fs.access(sameNameB.decrypted_path), { code: 'ENOENT' });
  });
