const { sequelize } = require('../models');
const User = require('../models/user');
const { assertCanDeactivateOrDelete } = require('./userRoleService');
const { revokeUserSessions } = require('./authSessionService');

function createUserDeactivationService({ UserModel = User, transaction = (fn) => sequelize.transaction(fn), assertCanDeactivate = assertCanDeactivateOrDelete, revokeSessions = revokeUserSessions } = {}) {
  async function deactivate(userId, auditContext, { transaction: existingTransaction } = {}) {
    const work = async (tx) => {
      await assertCanDeactivate(userId, 'deactivate_user', auditContext, tx);
      const user = await UserModel.findByPk(userId, { transaction: tx, lock: tx.LOCK.UPDATE });
      await user.update({ is_active: false }, { transaction: tx });
      await revokeSessions(userId, { transaction: tx });
      return user;
    };
    return existingTransaction ? work(existingTransaction) : transaction(work);
  }

  return { deactivate };
}

module.exports = { createUserDeactivationService, userDeactivationService: createUserDeactivationService() };
