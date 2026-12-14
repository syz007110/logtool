const User = require('../models/user');
const Role = require('../models/role');
const UserRole = require('../models/user_role');
const { logOperation } = require('../utils/operationLogger');
const { normalizePagination, MAX_PAGE_SIZE } = require('../constants/pagination');
const { Op } = require('sequelize');
const { sequelize } = require('../models');
const { assertCanDeactivateOrDelete } = require('../services/userRoleService');
const { fromHttpRequest } = require('../audit/httpAuditContext');
const { userAccountService } = require('../services/userAccountService');

function sendUserError(req, res, err) {
  if (err.code === 'PASSWORD_POLICY_VIOLATION') return res.status(400).json({ message: req.t(`user.${err.reasonKey || 'passwordRequired'}`) });
  if (err.code === 'OLD_PASSWORD_REQUIRED') return res.status(400).json({ message: req.t('user.oldPasswordRequired') });
  if (err.code === 'OLD_PASSWORD_INCORRECT') return res.status(400).json({ message: req.t('user.oldPasswordIncorrect') });
  if (err.code === 'USER_NOT_FOUND') return res.status(404).json({ message: req.t('shared.notFound') });
  if (err.code === 'USERNAME_EXISTS' || err.name === 'SequelizeUniqueConstraintError') return res.status(409).json({ message: req.t('user.usernameExists') });
  if (err.status === 422) return res.status(422).json({ code: err.code, message: err.message });
  return res.status(500).json({ message: req.t('shared.operationFailed'), error: err.message });
}

// 查询用户列表（支持分页和搜索）
const getUsers = async (req, res) => {
  try {
    const { search = '' } = req.query;
    const { page, limit } = normalizePagination(req.query.page, req.query.limit, MAX_PAGE_SIZE.STANDARD);
    
    // 构建查询条件
    const where = {};
    if (search) {
      const searchLower = String(search).toLowerCase().trim();
      where[Op.or] = [
        { username: { [Op.like]: `%${searchLower}%` } },
        { email: { [Op.like]: `%${searchLower}%` } }
      ];
    }
    
    // 查询用户及其角色（支持分页）
    const { count: total, rows: users } = await User.findAndCountAll({
      where,
      attributes: ['id', 'username', 'email', 'is_active', 'created_at'],
      include: [
        {
          model: UserRole,
          as: 'UserRoles',
          attributes: ['role_id'],
          required: false,
          include: [
            {
              model: Role,
              as: 'Role',
              attributes: ['code', 'name_zh', 'name_en']
            }
          ]
        }
      ],
      distinct: true, // 使用 distinct 避免多对多关联导致的重复计数
      order: [['id', 'DESC']], // 使用主键索引排序，性能更好
      limit,
      offset: (page - 1) * limit
    });
    
    // 整理返回格式，合并角色
    const result = users.map(u => ({
      id: u.id,
      username: u.username,
      email: u.email,
      is_active: u.is_active,
      created_at: u.created_at,
      roles: (u.UserRoles || []).map((membership) => membership.Role?.code).filter(Boolean)
    }));
    
    res.json({ 
      users: result, 
      total,
      page,
      limit
    });
  } catch (err) {
    res.status(500).json({ message: req.t('shared.operationFailed'), error: err.message });
  }
};

// 新建用户
const createUser = async (req, res) => {
  try {
    const { username, password, email } = req.body;
    if (!username || !password) return res.status(400).json({ message: req.t('user.requiredUsernamePassword') });
    const user = await userAccountService.create({ username, email, password });
    // 记录操作日志
    try {
      await logOperation({
        operation: req.t('user.operations.create'),
        description: req.t('user.operations.createDescription', { username }),
        user_id: req.user?.id,
        username: req.user?.username,
        ip: req.ip,
        user_agent: req.headers['user-agent'],
        details: { username, email }
      });
    } catch (logErr) {
      console.error(req.t('user.operations.logFailed'), logErr);
    }
    res.status(201).json({ message: req.t('shared.created'), user: { id: user.id, username: user.username, email: user.email } });
  } catch (err) {
    sendUserError(req, res, err);
  }
};

// 修改用户信息
const updateUser = async (req, res) => {
  try {
    const { id } = req.params;
    const { email, is_active, password, oldPassword } = req.body;
    const user = await User.findByPk(id);
    if (!user) return res.status(404).json({ message: req.t('shared.notFound') });
    
    const isUpdatingSelf = req.user.id === parseInt(id);
    await userAccountService.update(user.id, { email, isActive: is_active, password, oldPassword, isUpdatingSelf, auditContext: fromHttpRequest(req) });
    // 记录操作日志
    try {
      await logOperation({
        operation: req.t('user.operations.update'),
        description: req.t('user.operations.updateDescription', { username: user.username }),
        user_id: req.user?.id,
        username: req.user?.username,
        ip: req.ip,
        user_agent: req.headers['user-agent'],
        details: { id, email, is_active }
      });
    } catch (logErr) {
      console.error(req.t('user.operations.logFailed'), logErr);
    }
    res.json({ message: req.t('shared.updated') });
  } catch (err) {
    sendUserError(req, res, err);
  }
};

// 删除用户
const deleteUser = async (req, res) => {
  try {
    const { id } = req.params;
    const user = await User.findByPk(id);
    if (!user) return res.status(404).json({ message: req.t('shared.notFound') });
    await sequelize.transaction(async (transaction) => { await assertCanDeactivateOrDelete(user.id, 'delete_user', fromHttpRequest(req), transaction); await user.destroy({ transaction }); });
    // 记录操作日志
    try {
      await logOperation({
        operation: req.t('user.operations.delete'),
        description: req.t('user.operations.deleteDescription', { username: user.username }),
        user_id: req.user?.id,
        username: req.user?.username,
        ip: req.ip,
        user_agent: req.headers['user-agent'],
        details: { id, username: user.username }
      });
    } catch (logErr) {
      console.error(req.t('user.operations.logFailed'), logErr);
    }
    res.json({ message: req.t('shared.deleted') });
  } catch (err) {
    res.status(500).json({ message: req.t('shared.deleteFailed'), error: err.message });
  }
};

// 查询用户角色
const getUserRoles = async (req, res) => {
  try {
    const { id } = req.params;
    const roles = await UserRole.findAll({ where: { user_id: id }, include: [{ model: Role, as: 'Role', attributes: ['id', 'code', 'name_zh', 'name_en'] }] });
    res.json({ roles: roles.map((row) => row.Role).filter(Boolean) });
  } catch (err) {
    res.status(500).json({ message: req.t('shared.operationFailed'), error: err.message });
  }
};

module.exports = {
  getUsers,
  createUser,
  updateUser,
  deleteUser,
  getUserRoles
}; 
