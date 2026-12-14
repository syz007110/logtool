const { hospitalMasterService, HospitalMasterServiceError } = require('../services/hospitalMasterService');

function auditContextFromRequest(req) {
  return { actor: { type: 'USER', userId: req.user?.id, username: req.user?.username }, request: { requestId: req.id, ip: req.ip, userAgent: req.headers['user-agent'] } };
}

function publicHospital(record) {
  const data = record.toJSON ? record.toJSON() : record;
  const country = data.Country;
  const region = data.Region;
  return { id: data.id, code: data.hospital_code, name: data.hospital_name_std, countryCode: data.country_code, regionCode: data.region_code, regionId: data.region_id, active: !!data.status, createdAt: data.created_at, updatedAt: data.updated_at, country: country ? { code: country.country_code, name: country.country_name } : undefined, region: region ? { code: region.region_code, name: region.region_name } : undefined };
}

const resolveOrCreateHospital = async (req, res) => {
  try {
    const result = await hospitalMasterService.resolveOrCreate({ countryCode: req.body?.countryCode, regionId: req.body?.regionId, regionCode: req.body?.regionCode, name: req.body?.name }, auditContextFromRequest(req));
    return res.status(result.created ? 201 : 200).json({ hospital: publicHospital(result.hospital), created: result.created });
  } catch (error) {
    if (error instanceof HospitalMasterServiceError) return res.status(error.code.endsWith('_NOT_FOUND') ? 404 : error.code === 'HOSPITAL_CODE_EXHAUSTED' ? 409 : 400).json({ code: error.code, message: error.message });
    return res.status(500).json({ message: req.t('device.hospitalCreateFailed') });
  }
};

const listHospitals = async (req, res) => {
  try {
    const result = await hospitalMasterService.list({ search: req.query.search, countryCode: req.query.countryCode, regionCode: req.query.regionCode, status: req.query.status, page: req.query.page, limit: req.query.limit });
    return res.json({ items: result.rows.map(publicHospital), total: result.count, page: result.page, limit: result.limit });
  } catch (error) {
    if (error instanceof HospitalMasterServiceError) return res.status(400).json({ code: error.code, message: error.message });
    return res.status(500).json({ message: req.t('device.hospitalListFailed') });
  }
};

const suggestHospitals = async (req, res) => {
  const { query, countryCode, regionId, activeOnly } = req.query;
  if (typeof query !== 'string'
    || (countryCode !== undefined && (typeof countryCode !== 'string' || !/^[A-Z0-9]{2,16}$/i.test(countryCode)))
    || (regionId !== undefined && (
      typeof regionId !== 'string' || !/^[1-9]\d*$/.test(regionId) || !Number.isSafeInteger(Number(regionId))
    ))
    || (activeOnly !== undefined && !['true', 'false'].includes(activeOnly))) {
    return res.status(400).json({ code: 'INVALID_INPUT', message: req.t('shared.operationFailed') });
  }
  try {
    const rows = await hospitalMasterService.suggest({
      query, countryCode: countryCode?.toUpperCase(), regionId: Number(regionId) || undefined, activeOnly: activeOnly !== 'false'
    });
    const items = rows.map(row => ({
      id: row.id, code: row.hospital_code, name: row.hospital_name_std,
      countryCode: row.country_code, regionCode: row.region_code, regionId: row.region_id, active: !!row.status
    }));
    return res.json({ items });
  } catch (error) {
    if (error instanceof HospitalMasterServiceError) return res.status(400).json({ code: error.code, message: error.message });
    return res.status(500).json({ code: 'INTERNAL_ERROR', message: req.t('device.hospitalListFailed') });
  }
};

const updateHospitalName = async (req, res) => {
  try {
    if (req.body?.code !== undefined || req.body?.countryCode !== undefined || req.body?.regionCode !== undefined) return res.status(409).json({ code: 'HOSPITAL_IMMUTABLE_FIELD', message: '医院编号、国家和区域创建后不可修改' });
    if (typeof req.body?.name !== 'string') return res.status(400).json({ code: 'INVALID_INPUT', message: '必须提供 name' });
    const updated = await hospitalMasterService.rename(req.params.id, req.body.name, auditContextFromRequest(req));
    return res.json({ hospital: publicHospital(updated), message: req.t('shared.updated') });
  } catch (error) {
    if (error instanceof HospitalMasterServiceError) return res.status(error.code === 'HOSPITAL_NOT_FOUND' ? 404 : error.code === 'HOSPITAL_NAME_DUPLICATE' ? 409 : 400).json({ code: error.code, message: error.message });
    return res.status(500).json({ message: req.t('device.hospitalUpdateFailed') });
  }
};

const updateHospitalStatus = async (req, res) => {
  try {
    if (typeof req.body?.active !== 'boolean') return res.status(400).json({ code: 'INVALID_INPUT', message: '必须提供 active' });
    const updated = await hospitalMasterService.setActive(req.params.id, req.body.active, auditContextFromRequest(req));
    return res.json({ hospital: publicHospital(updated), message: req.t('shared.updated') });
  } catch (error) {
    if (error instanceof HospitalMasterServiceError) return res.status(error.code === 'HOSPITAL_NOT_FOUND' ? 404 : 400).json({ code: error.code, message: error.message });
    return res.status(500).json({ message: req.t('device.hospitalUpdateFailed') });
  }
};

const deleteHospital = async (req, res) => {
  try {
    await hospitalMasterService.remove(req.params.id, auditContextFromRequest(req));
    return res.status(204).send();
  } catch (error) {
    if (error instanceof HospitalMasterServiceError) return res.status(error.code === 'HOSPITAL_NOT_FOUND' ? 404 : error.code === 'HOSPITAL_IN_USE' ? 409 : 400).json({ code: error.code, message: error.message });
    return res.status(500).json({ message: req.t('device.hospitalDeleteFailed') });
  }
};

module.exports = { listHospitals, suggestHospitals, resolveOrCreateHospital, updateHospitalName, updateHospitalStatus, deleteHospital };
