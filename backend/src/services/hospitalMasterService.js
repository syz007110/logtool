'use strict';

const { sequelize } = require('../models');
const { Op, UniqueConstraintError } = require('sequelize');
const { normalizePagination, MAX_PAGE_SIZE } = require('../constants/pagination');
const Hospital = require('../models/hospital_master');
const Country = require('../models/geo_country');
const Region = require('../models/geo_region');
const Device = require('../models/device');
const { auditService } = require('./auditService');

class HospitalMasterServiceError extends Error {
  constructor(code, message, details = {}) { super(message); this.name = 'HospitalMasterServiceError'; this.code = code; this.details = details; }
}

function normalizeName(value) {
  const name = String(value ?? '').normalize('NFKC').trim().replace(/\s+/gu, ' ');
  if (!name || name.length > 255) throw new HospitalMasterServiceError('HOSPITAL_NAME_INVALID', '医院名称不能为空且不能超过 255 个字符');
  return name;
}

function normalizedName(value) { return normalizeName(value).toLocaleLowerCase(); }

function escapeLike(value) {
  return String(value).replace(/[\\%_]/g, '\\$&');
}

function createHospitalMasterService({ db = sequelize, hospital = Hospital, country = Country, region = Region, device = Device, audit = auditService } = {}) {
  async function suggest({ query, countryCode, regionId, activeOnly = true }) {
    const key = normalizedName(query);
    if (key.length < 2) throw new HospitalMasterServiceError('SEARCH_TOO_SHORT', '关键词至少需要 2 个字符');
    const matches = { [Op.like]: `%${escapeLike(key)}%` };
    return hospital.findAll({
      where: {
        ...(countryCode && { country_code: countryCode }),
        ...(regionId && { region_id: regionId }),
        ...(activeOnly && { status: true }),
        [Op.or]: [{ normalized_name: matches }, { hospital_code: matches }]
      },
      attributes: ['id', 'hospital_code', 'hospital_name_std', 'country_code', 'region_code', 'region_id', 'status'],
      order: [['hospital_name_std', 'ASC'], ['id', 'ASC']],
      limit: 20
    });
  }

  async function list({ search = '', countryCode, regionCode, status, page = 1, limit = 20 } = {}) {
    const query = String(search ?? '').trim();
    if (query.length === 1) throw new HospitalMasterServiceError('SEARCH_TOO_SHORT', '关键词至少需要 2 个字符');
    const where = {};
    if (countryCode) where.country_code = String(countryCode).trim().toUpperCase();
    if (regionCode) where.region_code = String(regionCode).trim();
    if (status !== undefined && status !== null && status !== '') where.status = !!(status === true || status === 'true' || status === 1 || status === '1');
    if (query.length >= 2) {
      const like = { [Op.like]: `%${escapeLike(query)}%`, [Op.escape]: '\\' };
      where[Op.or] = [{ hospital_code: like }, { hospital_name_std: like }];
    }
    const pagination = normalizePagination(page, limit, MAX_PAGE_SIZE.STANDARD);
    return hospital.findAndCountAll({
      where,
      include: [
        { model: country, as: 'Country', attributes: ['country_code', 'country_name'], required: false },
        { model: region, as: 'Region', attributes: ['region_code', 'region_name'], required: false }
      ],
      offset: (pagination.page - 1) * pagination.limit,
      limit: pagination.limit,
      order: [['created_at', 'DESC'], ['id', 'DESC']],
      distinct: true
    }).then(result => ({ ...result, ...pagination }));
  }

  async function resolveRegion(countryCode, regionId, regionCode, transaction) {
    const code = String(countryCode ?? '').trim().toUpperCase();
    if (!code || !(await country.findByPk(code, { transaction }))) throw new HospitalMasterServiceError('COUNTRY_NOT_FOUND', '国家编码不存在');
    let record = null;
    const options = { transaction, lock: transaction?.LOCK?.UPDATE };
    if (regionId !== undefined && regionId !== null && regionId !== '') record = await region.findByPk(Number(regionId), options);
    else record = await region.findOne({ where: { country_code: code, region_code: regionCode ? String(regionCode).trim() : '00' }, ...options });
    if (!record || record.country_code !== code) throw new HospitalMasterServiceError('REGION_REQUIRED', '区域不存在或与国家不匹配');
    return { countryCode: code, record };
  }

  async function nextCode(countryCode, regionCode, transaction) {
    const [rows] = await db.query(
      'SELECT next_sequence FROM hospital_code_counters WHERE country_code = :countryCode AND region_code = :regionCode FOR UPDATE',
      { replacements: { countryCode, regionCode }, transaction }
    );
    let next = rows[0]?.next_sequence;
    if (next == null) {
      await db.query('INSERT INTO hospital_code_counters (country_code, region_code, next_sequence) VALUES (:countryCode, :regionCode, 1)', { replacements: { countryCode, regionCode }, transaction });
      next = 1;
    }
    if (Number(next) > 9999) throw new HospitalMasterServiceError('HOSPITAL_CODE_EXHAUSTED', '医院编号已超过 9999');
    await db.query('UPDATE hospital_code_counters SET next_sequence = next_sequence + 1, updated_at = CURRENT_TIMESTAMP WHERE country_code = :countryCode AND region_code = :regionCode', { replacements: { countryCode, regionCode }, transaction });
    return `${countryCode}-${regionCode}-${String(next).padStart(4, '0')}`;
  }

  async function resolveOrCreate(command, auditContext, options = {}) {
    const work = async (transaction) => {
      const name = normalizeName(command.name ?? command.hospitalName);
      const key = normalizedName(name);
      const { countryCode, record: regionRecord } = await resolveRegion(command.countryCode, command.regionId, command.regionCode, transaction);
      const existing = await hospital.findOne({ where: { region_id: regionRecord.id, normalized_name: key }, transaction, lock: transaction.LOCK?.UPDATE });
      if (existing) return { hospital: existing, created: false };
      const code = await nextCode(countryCode, regionRecord.region_code, transaction);
      const created = await hospital.create({ hospital_code: code, hospital_name_std: name, normalized_name: key, country_code: countryCode, region_code: regionRecord.region_code, region_id: regionRecord.id, status: true, created_at: new Date(), updated_at: new Date() }, { transaction });
      if (audit) await audit.record(auditContext, { eventCode: 'HOSPITAL.CREATED', outcome: 'SUCCESS', target: { type: 'HOSPITAL', id: created.id }, details: { countryCode, regionCode: regionRecord.region_code } }, { transaction });
      return { hospital: created, created: true };
    };
    return options.transaction ? work(options.transaction) : db.transaction(work);
  }

  async function rename(id, name, auditContext, options = {}) {
    const work = async (transaction) => {
      const record = await hospital.findByPk(Number(id), { transaction, lock: transaction.LOCK?.UPDATE });
      if (!record) throw new HospitalMasterServiceError('HOSPITAL_NOT_FOUND', '医院不存在');
      const normalized = normalizeName(name);
      const key = normalizedName(normalized);
      const duplicate = await hospital.findOne({ where: { region_id: record.region_id, normalized_name: key, id: { [require('sequelize').Op.ne]: record.id } }, transaction });
      if (duplicate) throw new HospitalMasterServiceError('HOSPITAL_NAME_DUPLICATE', '同国家同区域内医院名称已存在');
      record.hospital_name_std = normalized;
      record.normalized_name = key;
      record.updated_at = new Date();
      try {
        await record.save({ transaction });
      } catch (error) {
        if (error instanceof UniqueConstraintError) {
          throw new HospitalMasterServiceError('HOSPITAL_NAME_DUPLICATE', '同国家同区域内医院名称已存在');
        }
        throw error;
      }
      if (audit) await audit.record(auditContext, { eventCode: 'HOSPITAL.RENAMED', outcome: 'SUCCESS', target: { type: 'HOSPITAL', id: record.id }, details: { nameChanged: true } }, { transaction });
      return record;
    };
    return options.transaction ? work(options.transaction) : db.transaction(work);
  }

  async function setActive(id, active, auditContext, options = {}) {
    const work = async (transaction) => {
      const record = await hospital.findByPk(Number(id), { transaction, lock: transaction.LOCK?.UPDATE });
      if (!record) throw new HospitalMasterServiceError('HOSPITAL_NOT_FOUND', '医院不存在');
      const activeBefore = !!record.status;
      record.status = !!active;
      record.updated_at = new Date();
      await record.save({ transaction });
      if (audit) await audit.record(auditContext, { eventCode: 'HOSPITAL.STATUS_CHANGED', outcome: 'SUCCESS', target: { type: 'HOSPITAL', id: record.id }, details: { activeBefore, activeAfter: record.status } }, { transaction });
      return record;
    };
    return options.transaction ? work(options.transaction) : db.transaction(work);
  }

  async function remove(id, auditContext, options = {}) {
    const work = async (transaction) => {
      const record = await hospital.findByPk(Number(id), { transaction, lock: transaction.LOCK?.UPDATE });
      if (!record) throw new HospitalMasterServiceError('HOSPITAL_NOT_FOUND', '医院不存在');
      const inUse = await device.count({ where: { hospital_id: record.id }, transaction });
      if (inUse > 0) throw new HospitalMasterServiceError('HOSPITAL_IN_USE', '医院已被设备引用，不能删除', { deviceCount: inUse });
      await record.destroy({ transaction });
      if (audit) await audit.record(auditContext, { eventCode: 'HOSPITAL.DELETED', outcome: 'SUCCESS', target: { type: 'HOSPITAL', id: record.id }, details: { countryCode: record.country_code, regionCode: record.region_code || '00' } }, { transaction });
    };
    return (options.transaction ? work(options.transaction) : db.transaction(work)).catch(async (error) => {
      if (audit && error instanceof HospitalMasterServiceError && error.code === 'HOSPITAL_IN_USE') {
        await audit.record(auditContext, { eventCode: 'HOSPITAL.DELETED', outcome: 'DENIED', reasonCode: error.code, target: { type: 'HOSPITAL', id: Number(id) }, details: { deviceCount: error.details?.deviceCount ?? 0 } });
      }
      throw error;
    });
  }

  return { list, suggest, resolveOrCreate, rename, setActive, remove, normalizeName, normalizedName, resolveRegion };
}

module.exports = { HospitalMasterServiceError, createHospitalMasterService, hospitalMasterService: createHospitalMasterService() };
