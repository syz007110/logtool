const bcrypt = require('bcryptjs');
const { sequelize } = require('../models');
const User = require('../models/user');
const { assignDefaultRole } = require('./userRoleService');
const { setLocalPassword } = require('./credentialService');
const { AuthError } = require('./authErrors');
const { userDeactivationService } = require('./userDeactivationService');

function createUserAccountService({ transaction = (work) => sequelize.transaction(work), UserModel = User, assignRole = assignDefaultRole, setPassword = setLocalPassword, deactivateUser = (id, context, options) => userDeactivationService.deactivate(id, context, options) } = {}) {
  return {
    async create({ username, email, password }) {
      return transaction(async (tx) => {
        if (await UserModel.findOne({ where: { username }, transaction: tx })) {
          throw new AuthError('USERNAME_EXISTS', 409, '用户名已存在');
        }
        const user = await UserModel.create({ username, email, password_hash: null }, { transaction: tx });
        await setPassword(user.id, password, { transaction: tx, UserModel });
        await assignRole(user.id, { transaction: tx });
        return user;
      });
    },
    async update(userId, { email, isActive, password, oldPassword, isUpdatingSelf, auditContext }) {
      return transaction(async (tx) => {
        // RBAC modifications lock the invariant row before locking users. Keep the same order.
        if (isActive === false) await deactivateUser(userId, auditContext, { transaction: tx });
        const user = await UserModel.findByPk(userId, { transaction: tx, lock: tx?.LOCK.UPDATE });
        if (!user) throw new AuthError('USER_NOT_FOUND', 404, '用户不存在');
        if (password) {
          if (isUpdatingSelf && !oldPassword) throw new AuthError('OLD_PASSWORD_REQUIRED', 400, '请输入原密码');
          if (isUpdatingSelf && (!user.password_hash || !await bcrypt.compare(oldPassword, user.password_hash))) {
            throw new AuthError('OLD_PASSWORD_INCORRECT', 400, '原密码错误');
          }
          await setPassword(user.id, password, { transaction: tx, UserModel });
        }
        const updates = {};
        if (email !== undefined) updates.email = email;
        if (isActive === true) updates.is_active = true;
        if (Object.keys(updates).length) await user.update(updates, { transaction: tx });
        return user;
      });
    }
  };
}

const userAccountService = createUserAccountService();
module.exports = { createUserAccountService, userAccountService };
