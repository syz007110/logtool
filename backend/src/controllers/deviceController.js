const { normalizePagination, MAX_PAGE_SIZE } = require('../constants/pagination');
const { DEVICE_NUMBER_SUFFIX_CODES } = require('../config/deviceNumberSuffixes');
const { deviceResolutionService, DeviceResolutionError } = require('../services/deviceResolutionService');
const { deviceMasterService, DeviceMasterError, parsePositiveId } = require('../services/deviceMasterService');
const { fromHttpRequest: auditContextFromRequest } = require('../audit/httpAuditContext');

function optionalId(value, field) {
  if (value == null || value === '') return undefined;
  return parsePositiveId(value, field);
}

// Canonical lookup for cross-module callers. A number is never resolved
// without its series; callers must use the canonical camelCase contract.
const resolveDeviceContext = async (req, res) => {
  try {
    const context = await deviceResolutionService.resolve({
      deviceId: req.query.deviceId,
      seriesId: req.query.seriesId,
      deviceNumber: req.query.deviceNumber
    });
    return res.json({ device: context });
  } catch (error) {
    if (error instanceof DeviceResolutionError) {
      const status = error.code === 'DEVICE_NOT_FOUND' ? 404 : error.code === 'DEVICE_AMBIGUOUS' ? 409 : 400;
      return res.status(status).json({ code: error.code, message: error.message });
    }
    return res.status(500).json({ message: req.t('shared.operationFailed') });
  }
};

function publicDevice(record) {
  const data = record.toJSON();
  return {
    id: data.id,
    deviceNumber: data.device_id,
    seriesId: data.series_id ?? null,
    deviceModelId: data.device_model_id ?? null,
    hospitalId: data.hospital_id ?? null,
    createdAt: data.created_at,
    updatedAt: data.updated_at
  };
}

function listItem(record) {
  const raw = record.toJSON();
  const data = publicDevice(record);
  const hospital = raw.HospitalMaster;
  const model = raw.DeviceModel;
  const series = model?.DeviceSeries;
  return {
    ...data,
    deviceModelId: model?.id || data.deviceModelId || null,
    deviceModel: model?.device_model || null,
    hospitalId: data.hospitalId || hospital?.id || null,
    hospitalCode: data.hospital_code || hospital?.hospital_code || null,
    hospitalName: hospital?.hospital_name_std || '',
    countryCode: hospital?.country_code || null,
    regionCode: hospital?.region_code || null,
    regionName: hospital?.Region?.region_name || null,
    seriesId: model?.series_id || data.seriesId || null,
    seriesCode: series?.series_code || null,
    seriesNameZh: series?.series_name_zh || null,
    seriesNameEn: series?.series_name_en || null
  };
}

const listDevices = async (req, res) => {
  try {
    const { search = '', countryCode, regionCode, hospitalId, seriesId } = req.query;
    const { page, limit } = normalizePagination(req.query.page, req.query.limit, MAX_PAGE_SIZE.STANDARD);
    const { count: total, rows } = await deviceMasterService.list({
      search,
      countryCode: String(countryCode ?? '').trim(),
      regionCode: String(regionCode ?? '').trim(),
      hospitalId: optionalId(hospitalId, 'hospitalId'),
      seriesId: optionalId(seriesId, 'seriesId'),
      offset: (page - 1) * limit,
      limit
    });
    return res.json({ devices: rows.map(listItem), total });
  } catch (error) {
    if (error instanceof DeviceMasterError) {
      return res.status(error.code === 'SEARCH_TOO_SHORT' ? 400 : 400).json({ code: error.code, message: error.message });
    }
    return res.status(500).json({ message: req.t('device.listFailed') });
  }
};

const getDeviceNumberSuffixes = (req, res) => res.json({ suffixCodes: DEVICE_NUMBER_SUFFIX_CODES });

const createDevice = async (req, res) => {
  const body = req.body ?? {};
  try {
    const command = {
      seriesId: parsePositiveId(body.seriesId, 'seriesId'),
      deviceModelId: parsePositiveId(body.deviceModelId, 'deviceModelId'),
      number: body.number,
      suffixCode: body.suffixCode,
      hospitalId: body.hospitalId
    };
    const device = await deviceMasterService.create(command, auditContextFromRequest(req));
    return res.status(201).json({ device: publicDevice(device), message: req.t('shared.created') });
  } catch (error) {
    if (error instanceof DeviceMasterError) {
      let status = 400;
      if (error.code === 'DEVICE_NUMBER_DUPLICATE') status = 409;
      else if (error.code.endsWith('_NOT_FOUND')) status = 404;
      return res.status(status).json({ code: error.code, message: error.message });
    }
    return res.status(500).json({ code: 'INTERNAL_ERROR', message: req.t('device.createFailed') });
  }
};

const updateDeviceHospital = async (req, res) => {
    const body = req.body ?? {};
  if (Object.keys(body).length !== 1 || !Object.hasOwn(body, 'hospitalId')
    || (body.hospitalId !== null && (!Number.isSafeInteger(body.hospitalId) || body.hospitalId < 1))) {
    return res.status(400).json({ code: 'INVALID_INPUT', message: 'hospitalId 必须为正整数或 null' });
  }
    try {
      const device = await deviceMasterService.updateHospital(
        req.params.id, body.hospitalId, auditContextFromRequest(req)
      );
      return res.json({ device: publicDevice(device), message: req.t('shared.updated') });
    } catch (error) {
      if (error instanceof DeviceMasterError) {
        let status = 400;
        if (error.code === 'DEVICE_NOT_FOUND' || error.code === 'HOSPITAL_NOT_FOUND') status = 404;
        if (error.code === 'HOSPITAL_INACTIVE') status = 409;
        return res.status(status).json({ code: error.code, message: error.message });
      }
      return res.status(500).json({ message: req.t('device.updateFailed') });
    }
  };

// 删除
const deleteDevice = async (req, res) => {
  try {
    const { id } = req.params;
    await deviceMasterService.remove(id, auditContextFromRequest(req));
    return res.status(204).send();
  } catch (e) {
    if (e instanceof DeviceMasterError) {
      const status = e.code === 'DEVICE_NOT_FOUND' ? 404 : e.code === 'DEVICE_IN_USE' ? 409 : 400;
      return res.status(status).json({ code: e.code, message: e.message });
    }
    res.status(500).json({ message: req.t('device.deleteFailed') });
  }
};

module.exports = {
  listDevices,
  getDeviceNumberSuffixes,
  resolveDeviceContext,
  createDevice,
  updateDeviceHospital,
  deleteDevice
};


