const { sequelize } = require('../models');
const User = require('../models/user');
const { getAuthorization } = require('./authorizationService');
const { setLocalPassword } = require('./credentialService');
const { revokeUserSessions } = require('./authSessionService');
const { auditService } = require('./auditService');
const { AuthError } = require('./authErrors');

const DENIED_CODES = new Set(['RECOVERY_TARGET_INVALID', 'RECOVERY_NOT_SUPER_ADMIN', 'RECOVERY_LOCAL_LOGIN_DISABLED', 'PASSWORD_POLICY_VIOLATION', 'RECOVERY_SESSION_VERSION_EXHAUSTED']);

function createAdminCredentialRecoveryService({
  transaction = (work) => sequelize.transaction(work),
  lockInvariant = (tx) => sequelize.query('SELECT id FROM rbac_invariant_lock WHERE id = 1 FOR UPDATE', { transaction: tx }),
  UserModel = User,
  authorization = getAuthorization,
  setPassword = setLocalPassword,
  revokeSessions = revokeUserSessions,
  audit = auditService
} = {}) {
  async function recover({ userId, username, password, ticketId, operatorId, enableLocalLogin = false }) {
    if (!Number.isSafeInteger(userId) || userId <= 0 || typeof username !== 'string' || !username.trim() || username.length > 100 || typeof ticketId !== 'string' || !ticketId.trim() || ticketId.length > 100 || typeof operatorId !== 'string' || !operatorId.trim() || operatorId.length > 100 || typeof enableLocalLogin !== 'boolean') {
      throw new AuthError('RECOVERY_REQUEST_INVALID', 400, '恢复参数无效');
    }
    const auditContext = { actor: { type: 'SYSTEM', userId: null, username: operatorId } };
    const target = { type: 'USER', id: userId };
    try {
      return await transaction(async (tx) => {
        await lockInvariant(tx);
        const user = await UserModel.findByPk(userId, { transaction: tx, lock: tx.LOCK.UPDATE });
        if (!user || user.username !== username || !user.is_active) throw new AuthError('RECOVERY_TARGET_INVALID', 400, '目标账户不匹配或不可用');
        const roles = await authorization(user.id, { transaction: tx });
        if (!roles.isSuperAdmin) throw new AuthError('RECOVERY_NOT_SUPER_ADMIN', 403, '目标账户不是超级管理员');
        const localLoginEnabledBefore = !!user.local_login_enabled;
        if (!localLoginEnabledBefore && !enableLocalLogin) throw new AuthError('RECOVERY_LOCAL_LOGIN_DISABLED', 403, '目标账户未启用本地登录；需显式允许开启');
        const nextVersion = (user.auth_session_version || 0) + 1;
        if (!Number.isSafeInteger(nextVersion) || nextVersion > 4294967295) throw new AuthError('RECOVERY_SESSION_VERSION_EXHAUSTED', 409, '会话版本不可用');
        if (typeof password !== 'string' || Buffer.byteLength(password, 'utf8') > 72) throw new AuthError('PASSWORD_POLICY_VIOLATION', 400, '临时密码不符合安全要求');
        await setPassword(user.id, password, { transaction: tx, UserModel });
        await user.update({ must_change_password: true, auth_session_version: nextVersion, ...(enableLocalLogin ? { local_login_enabled: true } : {}) }, { transaction: tx });
        const revokedSessionCount = await revokeSessions(user.id, { transaction: tx });
        await audit.record(auditContext, { eventCode: 'AUTH.ADMIN_CREDENTIAL_RECOVERED', outcome: 'SUCCESS', reasonCode: null, target, details: { ticketId, operatorId, revokedSessionCount, localLoginEnabledBefore, localLoginEnabledAfter: !!user.local_login_enabled } }, { transaction: tx });
        return { userId: user.id, username: user.username, revokedSessionCount, localLoginEnabledChanged: !localLoginEnabledBefore && !!user.local_login_enabled };
      });
    } catch (error) {
      if (error instanceof AuthError && DENIED_CODES.has(error.code)) {
        await audit.record(auditContext, { eventCode: 'AUTH.ADMIN_CREDENTIAL_RECOVERED', outcome: 'DENIED', reasonCode: error.code, target, details: { ticketId, operatorId } });
      }
      throw error;
    }
  }
  return { recover };
}

const adminCredentialRecoveryService = createAdminCredentialRecoveryService();
module.exports = { createAdminCredentialRecoveryService, adminCredentialRecoveryService };
