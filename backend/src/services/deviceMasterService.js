'use strict';

const { Op, UniqueConstraintError } = require('sequelize');
const { sequelize } = require('../models');
const Device = require('../models/device');
const DeviceModelDict = require('../models/device_model_dict');
const DeviceSeriesDict = require('../models/device_series_dict');
const HospitalMaster = require('../models/hospital_master');
const GeoRegion = require('../models/geo_region');
const { auditService } = require('./auditService');
const { deviceReferenceGuard } = require('./deviceReferenceGuard');
const { DEVICE_NUMBER_SUFFIX_CODES } = require('../config/deviceNumberSuffixes');

const DEVICE_NUMBER_SUFFIX_REGEX = new RegExp(`^(?:${DEVICE_NUMBER_SUFFIX_CODES.join('|')})$`, 'i');

class DeviceMasterError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'DeviceMasterError';
    this.code = code;
    this.details = details;
  }
}

function parsePositiveId(value, field) {
  const id = typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value) : value;
  if (!Number.isSafeInteger(id) || id <= 0) throw new DeviceMasterError('INVALID_INPUT', `${field} 必须为正整数`);
  return id;
}

function normalizeHospitalId(value) {
  return value == null || value === '' ? null : parsePositiveId(value, 'hospitalId');
}

function escapeLike(value) {
  return String(value).replace(/[\\%_]/g, '\\$&');
}

function normalizeModelName(value) {
  const name = String(value ?? '').trim();
  if (!/^[A-Z0-9]{2,20}$/.test(name)) {
    throw new DeviceMasterError('DEVICE_MODEL_INVALID', '设备型号必须为 2–20 位大写字母或数字');
  }
  return name;
}

function buildDeviceNumber(modelName, number, numberDigits = 3, suffixCode = '') {
  const digits = Number(numberDigits);
  if (!Number.isInteger(digits) || digits < 1 || digits > 9) {
    throw new DeviceMasterError('DEVICE_MODEL_INVALID', '设备编号补零位数必须为 1–9');
  }
  const rawNumber = String(number ?? '').trim();
  if (!/^\d+$/.test(rawNumber) || Number(rawNumber) <= 0 || rawNumber.length > digits) {
    throw new DeviceMasterError('DEVICE_NUMBER_INVALID', `设备编号数字部分必须为 1–${digits} 位正整数`);
  }
  const rawSuffix = typeof suffixCode === 'string' ? suffixCode.trim() : suffixCode ?? '';
  if (typeof rawSuffix !== 'string' || !DEVICE_NUMBER_SUFFIX_REGEX.test(rawSuffix)) {
    throw new DeviceMasterError('DEVICE_NUMBER_INVALID', '不支持该设备编号后缀');
  }
  const suffix = rawSuffix.toUpperCase();
  return `${modelName}-${rawNumber.padStart(digits, '0')}${suffix ? `-${suffix}` : ''}`;
}

function createDeviceMasterService({
  db = sequelize,
  device = Device,
  model = DeviceModelDict,
  series = DeviceSeriesDict,
  hospital = HospitalMaster,
  region = GeoRegion,
  audit = auditService,
  referenceGuard = deviceReferenceGuard
} = {}) {
  async function withTransaction(work, transaction) {
    // Preserve atomicity even when a caller handles the failure and commits its outer transaction.
    if (transaction) return db.transaction({ transaction }, work);
    return db.transaction(work);
  }

  async function list({ search, countryCode, regionCode, hospitalId, seriesId, offset, limit }) {
    const normalizedSearch = String(search ?? '').trim();
    if (normalizedSearch.length === 1) {
      throw new DeviceMasterError('SEARCH_TOO_SHORT', '关键词至少需要 2 个字符');
    }
    const where = {};
    if (hospitalId !== undefined) where.hospital_id = hospitalId;
    if (seriesId !== undefined) where.series_id = seriesId;
    if (normalizedSearch.length >= 2) {
      // Sequelize's MySQL generator does not support an Op.escape key. The
      // value is still normalized through escapeLike; the surrounding LIKE
      // expression remains parameterized and cannot inject SQL.
      const like = { [Op.like]: `%${escapeLike(normalizedSearch)}%` };
      where[Op.or] = [
        { device_id: like },
        { '$DeviceModel.device_model$': like },
        { '$HospitalMaster.hospital_name_std$': like }
      ];
    }

    const hospitalWhere = {};
    if (countryCode) hospitalWhere.country_code = countryCode;
    if (regionCode) hospitalWhere.region_code = regionCode;
    const filterByLocation = Object.keys(hospitalWhere).length > 0;

    return device.findAndCountAll({
      where,
      attributes: { exclude: ['device_key'] },
      include: [
        {
          model: hospital,
          as: 'HospitalMaster',
          attributes: ['id', 'hospital_code', 'hospital_name_std', 'country_code', 'region_code', 'status'],
          include: [{
            model: region,
            as: 'Region',
            attributes: ['region_code', 'region_name'],
            required: false,
            where: { country_code: { [Op.col]: 'HospitalMaster.country_code' } }
          }],
          required: filterByLocation,
          where: filterByLocation ? hospitalWhere : undefined
        },
        {
          model,
          as: 'DeviceModel',
          attributes: ['id', 'device_model', 'series_id'],
          required: false,
          include: [{
            model: series,
            as: 'DeviceSeries',
            attributes: ['id', 'series_code', 'series_name_zh', 'series_name_en'],
            required: false
          }]
        }
      ],
      offset,
      limit,
      order: [['created_at', 'DESC'], ['id', 'DESC']],
      distinct: true
    });
  }

  async function loadModel(modelId, selectedSeriesId, transaction) {
    const readOptions = { transaction, lock: transaction.LOCK?.SHARE };
    const modelRecord = await model.findByPk(modelId, readOptions);
    if (!modelRecord) throw new DeviceMasterError('DEVICE_MODEL_NOT_FOUND', '设备型号不存在');
    if (!modelRecord.is_active) throw new DeviceMasterError('DEVICE_MODEL_INACTIVE', '设备型号已停用');
    const seriesId = Number(modelRecord.series_id);
    if (seriesId !== selectedSeriesId) {
      throw new DeviceMasterError('DEVICE_MODEL_SERIES_MISMATCH', '所选设备型号不属于当前设备系列');
    }
    const seriesRecord = await series.findByPk(seriesId, readOptions);
    if (!seriesRecord || !seriesRecord.is_active) throw new DeviceMasterError('DEVICE_SERIES_INVALID', '设备系列无效或已停用');
    return { modelRecord, seriesId };
  }

  async function loadHospital(id, transaction) {
    if (id === null) return null;
    const record = await hospital.findByPk(id, { transaction, lock: transaction.LOCK?.SHARE });
    if (!record) throw new DeviceMasterError('HOSPITAL_NOT_FOUND', '医院不存在');
    if (!record.status) throw new DeviceMasterError('HOSPITAL_INACTIVE', '医院已停用，不能绑定');
    return record;
  }

  async function create(command, auditContext, options = {}) {
    const selectedSeriesId = parsePositiveId(command?.seriesId, 'seriesId');
    const modelId = parsePositiveId(command?.deviceModelId, 'deviceModelId');
    const work = async (transaction) => {
      const { modelRecord, seriesId } = await loadModel(modelId, selectedSeriesId, transaction);
      const hospitalRecord = await loadHospital(normalizeHospitalId(command.hospitalId), transaction);
      const deviceNumber = buildDeviceNumber(
        normalizeModelName(modelRecord.device_model),
        command.number,
        modelRecord.number_digits ?? 3,
        command.suffixCode
      );
      // Device numbers are unique within a series.  Even legacy callers must
      // use the same composite identity; a global device_id check would
      // incorrectly reject the same number in another series.
      const where = { series_id: seriesId, device_id: deviceNumber };
      const duplicate = () => new DeviceMasterError('DEVICE_NUMBER_DUPLICATE', '该系列下设备编号已存在');
      if (await device.findOne({ where, transaction })) throw duplicate();

      const created = await device.create({
        device_id: deviceNumber,
        series_id: seriesId,
        device_model_id: modelId,
        device_key: null,
        hospital_id: hospitalRecord?.id ?? null,
        hospital_code: hospitalRecord?.hospital_code ?? null,
        hospital: null,
        created_at: new Date(),
        updated_at: new Date()
      }, { transaction }).catch((error) => {
        if (error instanceof UniqueConstraintError) throw duplicate();
        throw error;
      });

      if (audit) await audit.record(auditContext, {
        eventCode: 'DEVICE.CREATED', outcome: 'SUCCESS',
        target: { type: 'DEVICE', id: created.id },
        details: { seriesId, deviceModelId: modelId, hospitalId: hospitalRecord?.id ?? null, hasSuffix: deviceNumber.split('-').length === 3 }
      }, { transaction });
      return created;
    };
    try {
      return await withTransaction(work, options.transaction);
    } catch (error) {
      if (audit && error instanceof DeviceMasterError && error.code === 'DEVICE_MODEL_SERIES_MISMATCH') {
        await audit.record(auditContext, {
          eventCode: 'DEVICE.CREATED', outcome: 'DENIED', reasonCode: error.code,
          details: { seriesId: selectedSeriesId, deviceModelId: modelId }
        });
      }
      throw error;
    }
  }

  async function updateHospital(internalId, hospitalId, auditContext, { transaction: outerTransaction, expectedIdentity = {} } = {}) {
    return withTransaction(async (transaction) => {
      const id = parsePositiveId(internalId, 'deviceId');
      const record = await device.findByPk(id, { transaction, lock: transaction.LOCK?.UPDATE });
      if (!record) throw new DeviceMasterError('DEVICE_NOT_FOUND', '设备不存在');
      const { deviceNumber, seriesId, deviceModelId } = expectedIdentity;
      if ((deviceNumber !== undefined && deviceNumber !== record.device_id)
        || (seriesId !== undefined && seriesId !== (record.series_id ?? null))
        || (deviceModelId !== undefined && deviceModelId !== (record.device_model_id ?? null))) {
        throw new DeviceMasterError('DEVICE_IMMUTABLE_FIELD', '设备编号、系列和型号创建后不可修改');
      }

      if (hospitalId === undefined) return record;
      const oldHospitalId = record.hospital_id ?? null;
      const newHospitalId = normalizeHospitalId(hospitalId);
      if (oldHospitalId === newHospitalId) return record;
      const hospitalRecord = await loadHospital(newHospitalId, transaction);
      record.hospital_id = newHospitalId;
      record.hospital_code = hospitalRecord?.hospital_code ?? null;
      record.hospital = null;
      record.updated_at = new Date();
      await record.save({ transaction });
      if (audit) await audit.record(auditContext, {
        eventCode: 'DEVICE.HOSPITAL_CHANGED', outcome: 'SUCCESS',
        target: { type: 'DEVICE', id: record.id },
        details: { oldHospitalId, newHospitalId }
      }, { transaction });
      return record;
    }, outerTransaction);
  }

  async function remove(internalId, auditContext, options = {}) {
    const id = parsePositiveId(internalId, 'deviceId');
    if (options.transaction) {
      throw new Error('Device deletion must own its transaction to hold the reference lock through completion');
    }
    return referenceGuard.withDeviceLock(id, () => db.transaction(async (transaction) => {
      const record = await device.findByPk(id, { transaction, lock: transaction.LOCK?.UPDATE });
      if (!record) throw new DeviceMasterError('DEVICE_NOT_FOUND', '设备不存在');
      try {
        await referenceGuard.assertNoReferences(record, { transaction });
      } catch (error) {
        if (error?.code === 'DEVICE_IN_USE') {
          throw new DeviceMasterError(error.code, error.message, error.details);
        }
        throw error;
      }
      await record.destroy({ transaction });
      if (audit) await audit.record(auditContext, {
        eventCode: 'DEVICE.DELETED', outcome: 'SUCCESS',
        target: { type: 'DEVICE', id: record.id },
        details: { seriesId: record.series_id ?? null, deviceModelId: record.device_model_id ?? null }
      }, { transaction });
    })).catch(async (error) => {
      if (audit && error instanceof DeviceMasterError && error.code === 'DEVICE_IN_USE') {
        await audit.record(auditContext, {
          eventCode: 'DEVICE.DELETED', outcome: 'DENIED', reasonCode: error.code,
          target: { type: 'DEVICE', id },
          details: {
            mysql: error.details?.mysql || {},
            postgres: error.details?.postgres || {}
          }
        });
      }
      throw error;
    });
  }

  return { list, create, updateHospital, remove, buildDeviceNumber };
}

const deviceMasterService = createDeviceMasterService();

module.exports = {
  DeviceMasterError,
  parsePositiveId,
  buildDeviceNumber,
  createDeviceMasterService,
  deviceMasterService
};
