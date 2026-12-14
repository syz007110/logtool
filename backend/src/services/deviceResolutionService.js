'use strict';

const Device = require('../models/device');
const DeviceModelDict = require('../models/device_model_dict');
const DeviceSeriesDict = require('../models/device_series_dict');
const HospitalMaster = require('../models/hospital_master');

class DeviceResolutionError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'DeviceResolutionError';
    this.code = code;
  }
}

function positiveInteger(value, field) {
  const number = Number(value);
  if (!Number.isInteger(number) || number <= 0) {
    throw new DeviceResolutionError('INVALID_INPUT', `${field} 必须为正整数`);
  }
  return number;
}

function normalizeDeviceNumber(value) {
  const number = String(value ?? '').trim();
  if (!number) throw new DeviceResolutionError('INVALID_INPUT', 'deviceNumber 不能为空');
  return number;
}

function asContext(device) {
  if (!device) return null;
  const value = typeof device.toJSON === 'function' ? device.toJSON() : device;
  return {
    deviceId: value.id,
    deviceNumber: value.device_id,
    seriesId: value.series_id ?? null,
    deviceModelId: value.device_model_id ?? null,
    hospitalId: value.hospital_id ?? null,
    hospitalCode: value.hospital_code ?? null,
    deviceModel: value.DeviceModel?.device_model ?? value.device_model ?? null,
    seriesCode: value.DeviceModel?.DeviceSeries?.series_code ?? null,
    hospitalName: value.HospitalMaster?.hospital_name_std ?? null
  };
}

/**
 * Canonical device lookup used by cross-module services.
 *
 * A caller may provide the immutable internal id, or the pair
 * (seriesId, deviceNumber). A number without a series is intentionally
 * rejected so a future cross-series duplicate cannot be resolved by guesswork.
 */
function createDeviceResolutionService({
  device = Device,
  deviceModel = DeviceModelDict,
  deviceSeries = DeviceSeriesDict,
  hospital = HospitalMaster
} = {}) {
  const include = [
    { model: deviceModel, as: 'DeviceModel', required: false, include: [{ model: deviceSeries, as: 'DeviceSeries', required: false }] },
    { model: hospital, as: 'HospitalMaster', required: false }
  ];

  async function resolveById(internalId, options = {}) {
    const id = positiveInteger(internalId, 'deviceId');
    const record = await device.findByPk(id, { include, transaction: options.transaction });
    if (!record) throw new DeviceResolutionError('DEVICE_NOT_FOUND', '设备不存在');
    return asContext(record);
  }

  async function resolveBySeriesAndNumber(seriesId, deviceNumber, options = {}) {
    const series = positiveInteger(seriesId, 'seriesId');
    const number = normalizeDeviceNumber(deviceNumber);
    const records = await device.findAll({
      where: { series_id: series, device_id: number },
      include,
      limit: 2,
      transaction: options.transaction
    });
    if (records.length === 0) throw new DeviceResolutionError('DEVICE_NOT_FOUND', '设备不存在');
    if (records.length > 1) throw new DeviceResolutionError('DEVICE_AMBIGUOUS', '设备编号匹配到多个设备');
    return asContext(records[0]);
  }

  async function resolve(input = {}, options = {}) {
    const hasId = input.deviceId !== undefined && input.deviceId !== null && input.deviceId !== '';
    const hasSeries = input.seriesId !== undefined && input.seriesId !== null && input.seriesId !== '';
    const hasNumber = input.deviceNumber !== undefined && input.deviceNumber !== null && input.deviceNumber !== '';
    if (hasId && (hasSeries || hasNumber)) {
      throw new DeviceResolutionError('INVALID_INPUT', 'deviceId 不得与 seriesId/deviceNumber 同时提交');
    }
    if (hasId) return resolveById(input.deviceId, options);
    if (!hasSeries || !hasNumber) {
      throw new DeviceResolutionError('DEVICE_SERIES_REQUIRED', '必须同时提供 seriesId 和 deviceNumber');
    }
    return resolveBySeriesAndNumber(input.seriesId, input.deviceNumber, options);
  }

  return { resolve, resolveById, resolveBySeriesAndNumber };
}

const deviceResolutionService = createDeviceResolutionService();

module.exports = {
  DeviceResolutionError,
  createDeviceResolutionService,
  deviceResolutionService
};
