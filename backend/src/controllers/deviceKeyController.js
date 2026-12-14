const keys = require('../services/deviceKeyService');
const { deviceResolutionService, DeviceResolutionError } = require('../services/deviceResolutionService');
const { fromHttpRequest } = require('../audit/httpAuditContext');
const { normalizePagination } = require('../constants/pagination');
const { maskDeviceKeys } = require('../utils/deviceKeyFormat');

const MASK = '**:**:**:**:**:**';
const statusByCode = { DEVICE_NOT_FOUND: 404, DEVICE_KEY_NOT_FOUND: 404, DEVICE_AMBIGUOUS: 409,
  DEVICE_KEY_AMBIGUOUS: 409, DEVICE_KEY_INTERVAL_OVERLAP: 409, INVALID_INPUT: 400, DEVICE_KEY_INVALID: 400 };

function endpoint(handler) {
  return async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try { await handler(req, res); } catch (error) {
      if (error instanceof keys.DeviceKeyError || error instanceof DeviceResolutionError) {
        return res.status(statusByCode[error.code] || 400).json({ code: error.code, message: error.message, conflictScope: error.conflictScope });
      }
      res.status(500).json({ code: 'INTERNAL_ERROR', message: req.t('shared.operationFailed') });
    }
  };
}

function id(value) {
  if (!['number', 'string'].includes(typeof value) || !/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) < 1) {
    throw new keys.DeviceKeyError('INVALID_INPUT', '记录 ID 必须为正整数');
  }
  return Number(value);
}

function keyCommand(body) {
  const allowed = new Set(['keyValue', 'validFrom', 'validTo', 'description', 'priority']);
  for (const field of Object.keys(body || {})) {
    if (!allowed.has(field)) throw new keys.DeviceKeyError('INVALID_INPUT', `不支持字段 ${field}`);
  }
  const updates = {};
  const fields = { keyValue: 'key_value', validFrom: 'valid_from_date', validTo: 'valid_to_date', description: 'description', priority: 'priority' };
  for (const [name, column] of Object.entries(fields)) {
    if (body[name] !== undefined) updates[column] = body[name];
  }
  if (updates.description != null && (typeof updates.description !== 'string' || updates.description.length > 255)) {
    throw new keys.DeviceKeyError('INVALID_INPUT', '描述不能超过 255 个字符');
  }
  if (updates.priority !== undefined && !Number.isSafeInteger(updates.priority)) throw new keys.DeviceKeyError('INVALID_INPUT', '优先级必须为整数');
  return updates;
}

function publicKey(row) {
  const description = row.description && maskDeviceKeys(row.description);
  return { id: row.id, maskedKey: MASK, deviceId: row.device_ref_id, validFrom: row.valid_from_date,
    validTo: row.valid_to_date, description, priority: row.priority };
}

const list = endpoint(async (req, res) => {
  const ref = id(req.params.id);
  const { page, limit } = normalizePagination(req.query.page, req.query.limit);
  const { count, rows } = await keys.getDeviceKeys(null, ref, { offset: (page - 1) * limit, limit });
  res.json({ keys: rows.map(publicKey), total: count, page, limit });
});

const create = endpoint(async (req, res) => {
  const ref = id(req.params.id);
  const input = keyCommand(req.body);
  const row = await keys.addDeviceKey(null, input.key_value, input.valid_from_date, input.valid_to_date,
    input.description, input.priority, req.user.id, { deviceRefId: ref, auditContext: fromHttpRequest(req) });
  res.status(201).json({ key: publicKey(row) });
});

const update = endpoint(async (req, res) => {
  const ref = req.params.id && id(req.params.id);
  const input = keyCommand(req.body);
  if (!Object.keys(input).length) throw new keys.DeviceKeyError('INVALID_INPUT', '请提供要修改的字段');
  const row = await keys.updateDeviceKey(id(req.params.keyId), input, { deviceRefId: ref, auditContext: fromHttpRequest(req) });
  res.json({ key: publicKey(row) });
});

const remove = endpoint(async (req, res) => {
  const ref = id(req.params.id);
  await keys.deleteDeviceKey(id(req.params.keyId), { deviceRefId: ref, auditContext: fromHttpRequest(req) });
  res.status(204).end();
});

const lookup = endpoint(async (req, res) => {
  const device = await keys.lookupDeviceByKey(req.body.key, req.body.at, fromHttpRequest(req));
  if (!device) throw new keys.DeviceKeyError('DEVICE_KEY_NOT_FOUND', '查询时点未找到使用该密钥的设备');
  res.json({ device });
});

function selectedFiles(body) {
  if (!Array.isArray(body.fileNames) || !body.fileNames.length || body.fileNames.length > 50) {
    throw new keys.DeviceKeyError('INVALID_INPUT', '请提供 1 到 50 个日志文件名');
  }
  return body.fileNames;
}

const lookupLogDevice = endpoint(async (req, res) => {
  const device = await keys.lookupDeviceForLogFiles(req.body.key, selectedFiles(req.body), fromHttpRequest(req));
  res.json({ deviceNumber: device?.deviceNumber ?? null, seriesId: device?.seriesId ?? null, deviceModelId: device?.deviceModelId ?? null });
});

const lookupLogKey = endpoint(async (req, res) => {
  const body = req.body || {};
  const number = body.deviceNumber;
  if (typeof number !== 'string' || !number) throw new keys.DeviceKeyError('INVALID_INPUT', '请提供设备编号');
  if (!body.seriesId) throw new keys.DeviceKeyError('INVALID_INPUT', '请提供系列');
  const hours = keys.logFileHours(selectedFiles(body));
  let ref = null;
  try { ref = (await deviceResolutionService.resolveBySeriesAndNumber(id(body.seriesId), number)).deviceId; } catch (error) {
    if (error.code === 'DEVICE_NOT_FOUND') return res.json({ available: false });
    throw error;
  }
  const available = await keys.hasKeysAtHours(number, ref, hours);
  res.json({ available });
});

const lookupLogModel = endpoint(async (req, res) => {
  let device;
  try { device = await deviceResolutionService.resolveBySeriesAndNumber(id(req.query.seriesId), req.query.deviceNumber); } catch (error) {
    if (error.code !== 'DEVICE_NOT_FOUND') throw error;
  }
  res.json({ deviceModel: device?.deviceModel ?? null, deviceModelId: device?.deviceModelId ?? null, seriesId: device?.seriesId ?? null });
});

module.exports = { list, create, update, remove, lookup, lookupLogDevice, lookupLogKey, lookupLogModel };
