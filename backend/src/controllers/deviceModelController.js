const { deviceModelService, DeviceModelServiceError } = require('../services/deviceModelService');

function auditContextFromRequest(req) {
  return { actor: { type: 'USER', userId: req.user?.id, username: req.user?.username }, request: { requestId: req.id, ip: req.ip, userAgent: req.headers['user-agent'] } };
}

function publicModel(record) {
  const data = record.toJSON ? record.toJSON() : record;
  const series = data.DeviceSeries;
  return {
    id: data.id,
    name: data.device_model,
    seriesId: data.series_id,
    numberDigits: data.number_digits,
    active: !!data.is_active,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
    series: series ? {
      id: series.id,
      code: series.series_code,
      nameZh: series.series_name_zh,
      nameEn: series.series_name_en,
      active: !!series.is_active
    } : undefined
  };
}

// GET /api/device-models?search=&page=&limit=
const listDeviceModels = async (req, res) => {
  try {
    const { search = '', page = 1, limit = 20, includeInactive = 'true', seriesId } = req.query;
    const result = await deviceModelService.list({ search, page, limit, includeInactive: String(includeInactive).toLowerCase() === 'true', seriesId });
    return res.json({ items: result.rows.map(publicModel), total: result.count, page: result.page, limit: result.limit });
  } catch (e) {
    if (e instanceof DeviceModelServiceError) return res.status(400).json({ code: e.code, message: e.message });
    return res.status(500).json({ message: req.t('device.modelListFailed') });
  }
};

// POST /api/device-models
const createDeviceModel = async (req, res) => {
  try {
    const created = await deviceModelService.create({
      seriesId: req.body?.seriesId,
      name: req.body?.name
    }, auditContextFromRequest(req));
    return res.status(201).json({ item: publicModel(created), message: req.t('shared.created') });
  } catch (e) {
    if (e instanceof DeviceModelServiceError) {
      const status = e.code === 'DEVICE_MODEL_DUPLICATE' ? 409 : e.code.endsWith('_NOT_FOUND') ? 404 : 400;
      return res.status(status).json({ code: e.code, message: e.message });
    }
    return res.status(500).json({ message: req.t('device.modelCreateFailed') });
  }
};

// PATCH /api/device-models/:id/status
const updateDeviceModelStatus = async (req, res) => {
  try {
    if (typeof req.body?.active !== 'boolean') {
      return res.status(400).json({ code: 'INVALID_INPUT', message: req.t('device.modelActiveRequired') });
    }
    const record = await deviceModelService.setActive(req.params.id, req.body.active, auditContextFromRequest(req));
    return res.json({ item: publicModel(record), message: req.t('shared.updated') });
  } catch (e) {
    if (e instanceof DeviceModelServiceError) {
      const status = e.code === 'DEVICE_MODEL_NOT_FOUND' ? 404 : ['DEVICE_MODEL_DUPLICATE', 'DEVICE_MODEL_IN_USE'].includes(e.code) ? 409 : 400;
      return res.status(status).json({ code: e.code, message: e.message });
    }
    return res.status(500).json({ message: req.t('device.modelUpdateFailed') });
  }
};

// DELETE /api/device-models/:id（与医院一致：有关联设备时不允许删除，可改为停用）
const deleteDeviceModel = async (req, res) => {
  try {
    await deviceModelService.remove(req.params.id, auditContextFromRequest(req));
    return res.status(204).send();
  } catch (e) {
    if (e instanceof DeviceModelServiceError) {
      const status = e.code === 'DEVICE_MODEL_NOT_FOUND' ? 404 : e.code === 'DEVICE_MODEL_IN_USE' ? 409 : 400;
      return res.status(status).json({ code: e.code, message: e.message });
    }
    return res.status(500).json({ message: req.t('device.modelDeleteFailed') });
  }
};

module.exports = {
  listDeviceModels,
  createDeviceModel,
  updateDeviceModelStatus,
  deleteDeviceModel
};


