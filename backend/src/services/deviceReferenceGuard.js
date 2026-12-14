'use strict';

const { createConnection } = require('mysql2/promise');
const { sequelize } = require('../models');
const { postgresqlSequelize } = require('../config/postgresql');
const Log = require('../models/log');
const DeviceKey = require('../models/deviceKey');
const MotionDataFile = require('../models/motion_data_file');
const Feedback = require('../models/feedback');

class DeviceReferenceGuardError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'DeviceReferenceGuardError';
    this.code = code;
    this.details = details;
  }
}

function openMysqlLockConnection() {
  const { host, port, database, username, password, dialectOptions } = sequelize.config;
  return createConnection({ ...dialectOptions, host, port, database, user: username, password });
}

function parseReferenceId(value) {
  const id = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new DeviceReferenceGuardError('INVALID_DEVICE', '缺少有效的设备内部主键');
  }
  return id;
}

function createDeviceReferenceGuard({
  openLockConnection = openMysqlLockConnection,
  postgres = postgresqlSequelize,
  mysqlReferences = { Log, DeviceKey, MotionDataFile, Feedback }
} = {}) {
  async function countMysqlReferences(device, transaction) {
    const counts = {};
    for (const [name, reference] of Object.entries(mysqlReferences)) {
      counts[name] = await reference.count({ where: { device_ref_id: device.id }, transaction });
    }
    return counts;
  }

  async function countPostgresReferences(device) {
    const counts = {};
    const queries = [
      ['surgeries', 'surgeries'],
      ['surgeryAnalysisTaskMeta', 'surgery_analysis_task_meta']
    ];
    for (const [key, table] of queries) {
      const [rows] = await postgres.query(
        `SELECT COUNT(*) AS count
           FROM "${table}"
           WHERE device_ref_id = :deviceRefId`,
        { replacements: { deviceRefId: device.id } }
      );
      counts[key] = Number(rows[0].count);
    }
    return counts;
  }

  async function collect(device, transaction) {
    const mysql = await countMysqlReferences(device, transaction);
    const postgres = await countPostgresReferences(device);
    return { mysql, postgres };
  }

  async function assertNoReferences(device, options = {}) {
    if (!device?.id) throw new DeviceReferenceGuardError('INVALID_DEVICE', '缺少设备内部主键');
    const counts = await collect(device, options.transaction);
    const hasReferences = [...Object.values(counts.mysql), ...Object.values(counts.postgres)]
      .some((count) => Number(count) > 0);
    if (hasReferences) {
      throw new DeviceReferenceGuardError('DEVICE_IN_USE', '设备已被业务数据引用，不能删除', counts);
    }
    return counts;
  }

  async function withDeviceLocks(deviceIds, work) {
    const ids = [...new Set(deviceIds.map(parseReferenceId))].sort((a, b) => a - b);
    if (ids.length === 0) return work(null, ids);

    // MySQL named locks are session-scoped. Use a dedicated connection so
    // neither a transaction finishing nor a pool checkout can release or reuse it.
    const connection = await openLockConnection();
    const acquiredIds = [];
    try {
      for (const id of ids) {
        const [[row]] = await connection.execute('SELECT GET_LOCK(?, 30) AS acquired', [`device-ref:${id}`]);
        if (Number(row?.acquired) !== 1) {
          throw new DeviceReferenceGuardError('DEVICE_REFERENCE_LOCK_TIMEOUT', '设备引用锁获取超时');
        }
        acquiredIds.push(id);
      }
      return await work(connection, ids);
    } finally {
      for (const id of acquiredIds.reverse()) {
        await connection.execute('SELECT RELEASE_LOCK(?)', [`device-ref:${id}`]).catch(() => {});
      }
      // Closing the session also releases any lock if a release query fails.
      connection.destroy();
    }
  }

  const withDeviceLock = (deviceId, work) => withDeviceLocks([deviceId], work);

  async function resolvePostgresReference(data, options = {}) {
    if (data.device_ref_id == null) {
      throw new DeviceReferenceGuardError('INVALID_DEVICE', '必须提供设备内部主键');
    }
    return { ...data, device_ref_id: parseReferenceId(data.device_ref_id) };
  }

  async function withPostgresReferences(payloads, write) {
    const deviceIds = payloads.map(payload => payload.device_ref_id).filter(id => id !== null);
    return withDeviceLocks(deviceIds, async (connection, ids) => {
      if (connection) {
        // A delete may have committed while this writer waited; don't resolve the number again.
        const placeholders = ids.map(() => '?').join(', ');
        const [deviceRows] = await connection.execute(`SELECT id FROM devices WHERE id IN (${placeholders})`, ids);
        const devices = Array.isArray(deviceRows) ? deviceRows : [];
        if (devices.length !== ids.length) throw new DeviceReferenceGuardError('DEVICE_NOT_FOUND', '设备不存在');
      }
      return postgres.transaction(transaction => write(payloads, transaction));
    });
  }

  async function resolvePostgresReferenceFromLogs(data, deviceRefIds = []) {
    const ids = Array.from(new Set(
      (Array.isArray(deviceRefIds) ? deviceRefIds : [])
        .filter((id) => id !== null && id !== undefined)
        .map(parseReferenceId)
    ));
    const hasUnknownSource = (Array.isArray(deviceRefIds) ? deviceRefIds : [])
      .some((id) => id === null || id === undefined);
    if (ids.length > 1) throw new DeviceReferenceGuardError('DEVICE_AMBIGUOUS', '来源日志无法唯一确认设备');
    if (ids.length === 1) {
      if (hasUnknownSource) throw new DeviceReferenceGuardError('DEVICE_AMBIGUOUS', '来源日志缺少设备内部主键');
      return { ...data, device_ref_id: ids[0] };
    }
    throw new DeviceReferenceGuardError('INVALID_DEVICE', '必须提供设备内部主键');
  }

  async function withPostgresReference(data, write, resolveOptions) {
    const payload = await resolvePostgresReference(data, resolveOptions);
    return withPostgresReferences([payload], ([row], transaction) => write(row, transaction));
  }

  return {
    assertNoReferences,
    withDeviceLock,
    resolvePostgresReference,
    resolvePostgresReferenceFromLogs,
    withPostgresReference,
    withPostgresReferences
  };
}

const deviceReferenceGuard = createDeviceReferenceGuard();

module.exports = {
  DeviceReferenceGuardError,
  createDeviceReferenceGuard,
  deviceReferenceGuard
};
