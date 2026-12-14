'use strict';

const { createHash } = require('node:crypto');
const { Op, Transaction } = require('sequelize');
const { sequelize } = require('../models');
const DeviceKey = require('../models/deviceKey');
const Device = require('../models/device');
const { auditService } = require('./auditService');
const { deviceResolutionService } = require('./deviceResolutionService');
const { normalizeMacAddress } = require('../utils/deviceKeyFormat');
const { extractTimeFromFileName } = require('../utils/logTimeExtractor');

class DeviceKeyError extends Error {
  constructor(code, message, conflictScope) {
    super(message);
    this.code = code;
    this.conflictScope = conflictScope;
  }
}

function canonicalKey(value) {
  const key = normalizeMacAddress(value);
  if (!key) throw new DeviceKeyError('DEVICE_KEY_INVALID', '请检查密钥格式，应为六组两位十六进制数，以冒号或连字符分隔');
  return key;
}

function floorToHour(input) {
  let date;
  if (input instanceof Date) date = new Date(input.getTime());
  else if (typeof input === 'string') {
    const value = input.trim();
    const match = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})?)?$/.exec(value);
    if (match) {
      const [, year, month, day, hour = '00', minute = '00', second = '00'] = match;
      const calendar = new Date(Date.UTC(+year, +month - 1, +day));
      if (calendar.getUTCMonth() === +month - 1 && calendar.getUTCDate() === +day && +hour < 24 && +minute < 60 && +second < 60) {
        date = new Date(value.length === 10 ? `${value}T00:00:00` : value.replace(' ', 'T'));
      }
    }
  }
  if (!date || !Number.isFinite(date.getTime())) throw new DeviceKeyError('INVALID_INPUT', '请检查日期和时间');
  date.setMinutes(0, 0, 0);
  return date;
}

function formatDateTimeHour(input) {
  const d = floorToHour(input);
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:00:00`;
}

function assertValidRange(validFrom, validTo) {
  const from = floorToHour(validFrom);
  const to = validTo == null || validTo === '' ? null : floorToHour(validTo);
  if (to && from >= to) throw new DeviceKeyError('INVALID_INPUT', '生效起始时间必须早于结束时间');
  return { from, to };
}

function rangesOverlap(fromA, toA, fromB, toB) {
  return (!toB || floorToHour(fromA) < floorToHour(toB)) && (!toA || floorToHour(fromB) < floorToHour(toA));
}

function keyHash(canonical) {
  return createHash('sha256').update(canonical).digest('hex');
}

const writeOptions = { isolationLevel: Transaction.ISOLATION_LEVELS.READ_COMMITTED };

// Lock the immutable device first (including when it has no keys), then the
// old/new key identities in deterministic order. READ COMMITTED ensures that
// checks after waiting see the writer that just committed, without gap locks.
async function lockKeys(keys, transaction) {
  for (const hash of [...new Set(keys.map(keyHash))].sort()) {
    // InnoDB takes an exclusive record lock on both insert and duplicate update.
    await sequelize.query(`INSERT INTO device_key_locks (key_lock_hash) VALUES ($1)
      ON DUPLICATE KEY UPDATE key_lock_hash = VALUES(key_lock_hash)`, { bind: [hash], transaction });
  }
}

async function findOwner(number, ref, transaction) {
  const attributes = ['id', 'device_id'];
  if (ref != null) {
    const owner = await Device.findByPk(ref, { attributes, transaction });
    return owner && (!number || owner.device_id === number) ? owner : null;
  }
  if (!number || number === '0000-00') return null;
  const rows = await Device.findAll({ where: { device_id: number }, attributes, limit: 2, transaction });
  if (rows.length > 1) throw new DeviceKeyError('DEVICE_AMBIGUOUS', '设备编号跨系列重复，请使用设备内部 ID');
  return rows[0] || null;
}

async function lockOwner(number, ref, transaction) {
  const id = ref ?? (await findOwner(number, null, transaction))?.id;
  const row = id && await Device.findByPk(id, { attributes: ['id', 'device_id'], transaction, lock: transaction.LOCK.UPDATE });
  if (!row || (number && row.device_id !== number)) throw new DeviceKeyError('DEVICE_NOT_FOUND', '设备不存在');
  return row.id;
}

function activeAt(at) {
  return { valid_from_date: { [Op.lte]: at }, [Op.or]: [{ valid_to_date: null }, { valid_to_date: { [Op.gt]: at } }] };
}

async function assertNoOverlap(ownerId, canonical, { from, to }, excludeId, transaction) {
  const interval = { [Op.or]: [{ valid_to_date: null }, { valid_to_date: { [Op.gt]: from } }] };
  if (to) interval.valid_from_date = { [Op.lt]: to };
  if (excludeId) interval.id = { [Op.ne]: excludeId };
  const find = where => DeviceKey.findOne({ where: { ...interval, ...where }, attributes: ['id'], transaction });
  if (await find({ key_lock_hash: keyHash(canonical), device_ref_id: { [Op.ne]: ownerId } })) {
    const error = new DeviceKeyError('DEVICE_KEY_INTERVAL_OVERLAP', '该密钥在所选时段已分配给其他设备，请调整有效期或核对密钥', 'otherDevice');
    error.deviceRefId = ownerId;
    throw error;
  }
  if (await find({ device_ref_id: ownerId })) {
    const error = new DeviceKeyError('DEVICE_KEY_INTERVAL_OVERLAP', '所选时段与本设备已有密钥重叠，请调整有效期', 'sameDevice');
    error.deviceRefId = ownerId;
    throw error;
  }
}

async function recordChange(action, row, descriptionChanged, auditContext, transaction) {
  await auditService.record(auditContext, {
    eventCode: `DEVICE_KEY.${action}`, outcome: 'SUCCESS', target: { type: 'DEVICE_KEY', id: row.id },
    details: {
      internalDeviceId: row.device_ref_id, validFrom: row.valid_from_date.toISOString(),
      validTo: row.valid_to_date?.toISOString() || null, descriptionChanged
    }
  }, { transaction });
}

async function recordDeniedKeyChange(action, error, auditContext) {
  await auditService.record(auditContext, {
    eventCode: `DEVICE_KEY.${action}`,
    outcome: 'DENIED',
    reasonCode: error.code,
    details: {
      internalDeviceId: Number(error.deviceRefId),
      conflictScope: error.conflictScope
    }
  });
}

async function insertKey(deviceRefId, canonical, range, { description, priority, createdBy, auditContext }, transaction) {
  await assertNoOverlap(deviceRefId, canonical, range, null, transaction);
  const row = await DeviceKey.create({
    device_ref_id: deviceRefId, key_value: canonical,
    valid_from_date: range.from, valid_to_date: range.to, description, priority, created_by: createdBy
  }, { transaction });
  await recordChange('CREATED', row, Boolean(description), auditContext, transaction);
  return row;
}

async function addDeviceKey(number, key, from, to = null, description = '', priority = 0, createdBy = null, options = {}) {
  const canonical = canonicalKey(key);
  const range = assertValidRange(from, to);
  try {
    return await sequelize.transaction(writeOptions, async transaction => {
      const deviceRefId = await lockOwner(number, options.deviceRefId, transaction);
      await lockKeys([canonical], transaction);
      return insertKey(deviceRefId, canonical, range, { description, priority, createdBy, auditContext: options.auditContext }, transaction);
    });
  } catch (error) {
    if (error.code === 'DEVICE_KEY_INTERVAL_OVERLAP') await recordDeniedKeyChange('CREATED', error, options.auditContext);
    throw error;
  }
}

async function withLockedRecord(keyId, options, work) {
  const missing = () => new DeviceKeyError('DEVICE_KEY_NOT_FOUND', '密钥记录不存在');
  return sequelize.transaction(writeOptions, async transaction => {
    const ref = options.deviceRefId ?? (await DeviceKey.findByPk(keyId, { attributes: ['device_ref_id'], transaction }))?.device_ref_id;
    if (!ref) throw missing();
    await lockOwner(null, ref, transaction);
    const row = await DeviceKey.findOne({ where: { id: keyId, device_ref_id: ref }, transaction });
    if (!row) throw missing();
    return work(row, transaction);
  });
}

async function updateDeviceKey(keyId, updates, options = {}) {
  try {
    return await withLockedRecord(keyId, options, async (row, transaction) => {
      const key = updates.key_value === undefined ? row.key_value : canonicalKey(updates.key_value);
      const range = assertValidRange(updates.valid_from_date === undefined ? row.valid_from_date : updates.valid_from_date,
        updates.valid_to_date === undefined ? row.valid_to_date : updates.valid_to_date);
      await lockKeys([row.key_value, key], transaction);
      await assertNoOverlap(row.device_ref_id, key, range, row.id, transaction);
      const descriptionChanged = updates.description !== undefined && updates.description !== row.description;
      await row.update({ key_value: key, valid_from_date: range.from, valid_to_date: range.to,
        description: updates.description, priority: updates.priority, updated_at: new Date()
      }, { transaction });
      await recordChange('UPDATED', row, descriptionChanged, options.auditContext, transaction);
      return row;
    });
  } catch (error) {
    if (error.code === 'DEVICE_KEY_INTERVAL_OVERLAP') await recordDeniedKeyChange('UPDATED', error, options.auditContext);
    throw error;
  }
}

async function removeRow(row, auditContext, transaction) {
  await row.destroy({ transaction });
  await recordChange('DELETED', row, false, auditContext, transaction);
}

async function deleteDeviceKey(keyId, options = {}) {
  return withLockedRecord(keyId, options, async (row, transaction) => {
    await lockKeys([row.key_value], transaction);
    await removeRow(row, options.auditContext, transaction);
    return true;
  });
}

async function getKeyRecordForDeviceAndDate(number, at, ref = null) {
  const owner = await findOwner(number, ref);
  if (!owner) return null;
  return DeviceKey.findOne({ where: { device_ref_id: owner.id, ...activeAt(floorToHour(at ?? new Date())) } });
}

async function getKeyForDeviceAndDate(number, at, ref = null) {
  const row = await getKeyRecordForDeviceAndDate(number, at, ref);
  return row?.key_value ?? null;
}

async function getDeviceKeys(number, ref = null, pageOptions = {}) {
  const owner = await findOwner(number, ref);
  if (!owner) throw new DeviceKeyError('DEVICE_NOT_FOUND', '设备不存在');
  return DeviceKey.findAndCountAll({ where: { device_ref_id: owner.id },
    attributes: ['id', 'device_ref_id', 'valid_from_date', 'valid_to_date', 'description', 'priority'],
    order: [['valid_from_date', 'ASC']], ...pageOptions });
}

async function lookupAtHours(value, hours, atProvided, auditContext) {
  const key = canonicalKey(value);
  const identity = { key_lock_hash: keyHash(key), key_value: key };
  // All hours of one batch must see the same committed history and produce one audit event.
  const result = await sequelize.transaction(async transaction => {
    let ownerId = null;
    let ambiguous = false;
    for (const hour of hours) {
      const rows = await DeviceKey.findAll({ where: { ...identity, ...activeAt(hour) }, attributes: ['device_ref_id'], limit: 2, transaction });
      if (rows.length !== 1 || (ownerId !== null && rows[0].device_ref_id !== ownerId)) {
        ambiguous = rows.length > 1;
        ownerId = null;
        break;
      }
      ownerId = rows[0].device_ref_id;
    }
    const device = ownerId === null ? null : await deviceResolutionService.resolveById(ownerId, { transaction });
    await auditService.record(auditContext, {
      eventCode: 'DEVICE_KEY.LOOKUP', outcome: device ? 'SUCCESS' : 'FAILURE',
      reasonCode: device ? null : (ambiguous ? 'DEVICE_KEY_AMBIGUOUS' : 'DEVICE_KEY_NOT_FOUND'),
      target: device ? { type: 'DEVICE', id: device.deviceId } : null, details: { matched: Boolean(device), atProvided }
    }, { transaction });
    return { device, ambiguous };
  });
  if (result.ambiguous) throw new DeviceKeyError('DEVICE_KEY_AMBIGUOUS', '该密钥在查询时点存在多个匹配，请核对密钥历史');
  return result.device;
}

function lookupDeviceByKey(value, at, auditContext) {
  return lookupAtHours(value, [floorToHour(at === undefined ? new Date() : at)], at !== undefined, auditContext);
}

async function writebackUserKeyFromUpload({ deviceId, deviceRefId = null, keyValue, logTime, auditContext }) {
  if (!deviceId || deviceId === '0000-00' || !keyValue) return null;
  const canonical = canonicalKey(keyValue);
  const hour = floorToHour(logTime ?? new Date());
  return sequelize.transaction(writeOptions, async transaction => {
    const ownerId = await lockOwner(deviceId, deviceRefId, transaction);
    const where = { device_ref_id: ownerId };
    const matched = await DeviceKey.findOne({ where: { ...where, ...activeAt(hour) }, transaction });
    await lockKeys(matched ? [canonical, matched.key_value] : [canonical], transaction);
    if (matched?.key_value === canonical) return matched;
    if (matched && matched.valid_from_date >= hour) return null;

    const first = !matched && !await DeviceKey.count({ where, transaction });
    const next = first ? null : await DeviceKey.findOne({ where: { ...where, valid_from_date: { [Op.gt]: hour } },
      attributes: ['valid_from_date'], order: [['valid_from_date', 'ASC']], transaction });
    if (matched) {
      await matched.update({ valid_to_date: hour }, { transaction });
      await recordChange('UPDATED', matched, false, auditContext, transaction);
    }
    const range = assertValidRange(first ? '1970-01-01' : hour, next?.valid_from_date);
    return insertKey(ownerId, canonical, range, { description: first ? 'auto-init from upload' : 'auto-writeback from upload', auditContext }, transaction);
  });
}

function logFileHours(fileNames) {
  if (!Array.isArray(fileNames) || !fileNames.length) throw new DeviceKeyError('INVALID_INPUT', '请选择日志文件');
  const hours = new Set();
  for (const name of fileNames) {
    const date = extractTimeFromFileName(name);
    if (!date) throw new DeviceKeyError('INVALID_INPUT', '无法从日志文件名解析查询时点');
    hours.add(floorToHour(date).getTime());
  }
  return Array.from(hours, time => new Date(time));
}

// A batch upload has a single device field. Fill it only if every file hour
// resolves to the same internal device (numbers can repeat across series).
function lookupDeviceForLogFiles(key, fileNames, auditContext) {
  return lookupAtHours(key, logFileHours(fileNames), true, auditContext);
}

async function hasKeysAtHours(number, ref, hours) {
  const owner = await findOwner(number, ref);
  if (!owner) return false;
  for (const hour of hours) {
    const match = await DeviceKey.findOne({ where: { device_ref_id: owner.id, ...activeAt(hour) }, attributes: ['id'] });
    if (!match) return false;
  }
  return true;
}

// Replacing a CSV history must not delete the old records if a new interval conflicts.
async function importDeviceKeys(deviceRefId, keys, replace) {
  return sequelize.transaction(writeOptions, async transaction => {
    const ownerId = await lockOwner(null, deviceRefId, transaction);
    const existing = await DeviceKey.findAll({ where: { device_ref_id: ownerId }, transaction });
    const normalizedKeys = keys.map(key => ({ ...key, key_value: canonicalKey(key.key_value) }));
    const locks = normalizedKeys.map(key => key.key_value);
    if (replace) locks.push(...existing.map(row => row.key_value));
    await lockKeys(locks, transaction);
    if (replace) for (const row of existing) await removeRow(row, null, transaction);
    let inserted = 0;
    for (const key of normalizedKeys) {
      const range = assertValidRange(key.valid_from_date, key.valid_to_date);
      if (!replace && existing.some(row => row.key_value === key.key_value && +row.valid_from_date === +range.from)) continue;
      await insertKey(ownerId, key.key_value, range, { description: 'imported from csv' }, transaction);
      inserted++;
    }
    return inserted;
  });
}

module.exports = { DeviceKeyError, getKeyForDeviceAndDate, getDeviceKeys, addDeviceKey, updateDeviceKey, deleteDeviceKey,
  lookupDeviceByKey, lookupDeviceForLogFiles, logFileHours, hasKeysAtHours, writebackUserKeyFromUpload, importDeviceKeys,
  floorToHour, formatDateTimeHour, assertValidRange, rangesOverlap };
