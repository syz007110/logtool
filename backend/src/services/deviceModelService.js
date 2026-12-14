'use strict';

const { sequelize } = require('../models');
const { Op } = require('sequelize');
const { normalizePagination, MAX_PAGE_SIZE } = require('../constants/pagination');
const DeviceModel = require('../models/device_model_dict');
const DeviceSeries = require('../models/device_series_dict');
const Device = require('../models/device');
const { auditService } = require('./auditService');

class DeviceModelServiceError extends Error {
  constructor(code, message, details = {}) { super(message); this.name = 'DeviceModelServiceError'; this.code = code; this.details = details; }
}

function normalizeName(value) {
  const name = String(value ?? '').trim();
  if (!/^[A-Z0-9]{2,20}$/.test(name)) throw new DeviceModelServiceError('DEVICE_MODEL_INVALID', '设备型号必须为 2–20 位大写字母或数字');
  return name;
}

function escapeLike(value) {
  return String(value).replace(/[\\%_]/g, '\\$&');
}

function createDeviceModelService({ db = sequelize, model = DeviceModel, series = DeviceSeries, device = Device, audit = auditService } = {}) {
  async function list({ search = '', seriesId, includeInactive = true, page = 1, limit = 20 } = {}) {
    const query = String(search ?? '').trim();
    if (query.length === 1) throw new DeviceModelServiceError('SEARCH_TOO_SHORT', '关键词至少需要 2 个字符');
    const where = {};
    if (!includeInactive) where.is_active = true;
    if (query.length >= 2) where.device_model = { [Op.like]: `%${escapeLike(query)}%`, [Op.escape]: '\\' };
    if (seriesId !== undefined && seriesId !== null && seriesId !== '') {
      const parsed = Number(seriesId);
      if (!Number.isInteger(parsed) || parsed <= 0) throw new DeviceModelServiceError('INVALID_INPUT', 'seriesId 必须为正整数');
      where.series_id = parsed;
    }
    const pagination = normalizePagination(page, limit, MAX_PAGE_SIZE.DEVICE_MODEL);
    return model.findAndCountAll({
      where,
      include: [{ model: series, as: 'DeviceSeries', attributes: ['id', 'series_code', 'series_name_zh', 'series_name_en', 'is_active'], required: false }],
      order: [['device_model', 'ASC'], ['id', 'ASC']],
      offset: (pagination.page - 1) * pagination.limit,
      limit: pagination.limit,
      distinct: true
    }).then(result => ({ ...result, ...pagination }));
  }

  async function create(command, auditContext, options = {}) {
    const work = async (transaction) => {
      const seriesId = Number(command.seriesId);
      if (!Number.isInteger(seriesId) || seriesId <= 0) throw new DeviceModelServiceError('INVALID_INPUT', 'seriesId 必须为正整数');
      const name = normalizeName(command.name ?? command.deviceModel);
      const seriesRecord = await series.findByPk(seriesId, { transaction });
      if (!seriesRecord || !seriesRecord.is_active) throw new DeviceModelServiceError('DEVICE_SERIES_INVALID', '设备系列无效或已停用');
      const existed = await model.findOne({ where: { series_id: seriesId, device_model: name }, transaction });
      if (existed) throw new DeviceModelServiceError('DEVICE_MODEL_DUPLICATE', '该系列下设备型号已存在');
      const created = await model.create({ device_model: name, series_id: seriesId, number_digits: 3, is_active: true, created_at: new Date(), updated_at: new Date() }, { transaction });
      if (audit) await audit.record(auditContext, { eventCode: 'DEVICE_MODEL.CREATED', outcome: 'SUCCESS', target: { type: 'DEVICE_MODEL', id: created.id }, details: { seriesId, numberDigits: 3 } }, { transaction });
      return created;
    };
    return options.transaction ? work(options.transaction) : db.transaction(work);
  }

  async function setActive(id, active, auditContext, options = {}) {
    const work = async (transaction) => {
      const record = await model.findByPk(Number(id), { transaction, lock: transaction.LOCK?.UPDATE });
      if (!record) throw new DeviceModelServiceError('DEVICE_MODEL_NOT_FOUND', '设备型号不存在');
      const activeBefore = !!record.is_active;
      record.is_active = !!active;
      record.updated_at = new Date();
      await record.save({ transaction });
      if (audit) await audit.record(auditContext, { eventCode: 'DEVICE_MODEL.STATUS_CHANGED', outcome: 'SUCCESS', target: { type: 'DEVICE_MODEL', id: record.id }, details: { activeBefore, activeAfter: record.is_active } }, { transaction });
      return record;
    };
    return options.transaction ? work(options.transaction) : db.transaction(work);
  }

  async function remove(id, auditContext, options = {}) {
    const work = async (transaction) => {
      const record = await model.findByPk(Number(id), { transaction, lock: transaction.LOCK?.UPDATE });
      if (!record) throw new DeviceModelServiceError('DEVICE_MODEL_NOT_FOUND', '设备型号不存在');
      const count = await device.count({ where: { device_model_id: record.id }, transaction });
      if (count > 0) throw new DeviceModelServiceError('DEVICE_MODEL_IN_USE', '该型号已有关联设备，不能删除', { deviceCount: count });
      await record.destroy({ transaction });
      if (audit) await audit.record(auditContext, { eventCode: 'DEVICE_MODEL.DELETED', outcome: 'SUCCESS', target: { type: 'DEVICE_MODEL', id: record.id }, details: { seriesId: Number(record.series_id) } }, { transaction });
    };
    return (options.transaction ? work(options.transaction) : db.transaction(work)).catch(async (error) => {
      if (audit && error instanceof DeviceModelServiceError && error.code === 'DEVICE_MODEL_IN_USE') {
        await audit.record(auditContext, { eventCode: 'DEVICE_MODEL.DELETED', outcome: 'DENIED', reasonCode: error.code, target: { type: 'DEVICE_MODEL', id: Number(id) }, details: { deviceCount: error.details?.deviceCount ?? 0 } });
      }
      throw error;
    });
  }

  return { list, create, setActive, remove, normalizeName };
}

module.exports = { DeviceModelServiceError, createDeviceModelService, deviceModelService: createDeviceModelService() };
