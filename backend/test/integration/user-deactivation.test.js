const test = require('node:test');
const assert = require('node:assert/strict');
const { sequelize } = require('../../src/models');
const { defineAssociations } = require('../../src/models/associations');
const { assertTestDatabaseEnvironment } = require('../../src/testing/testEnvironment');
const User = require('../../src/models/user');
const RefreshToken = require('../../src/models/refresh_token');
const { userDeactivationService, createUserDeactivationService } = require('../../src/services/userDeactivationService');
const { authenticationService } = require('../../src/services/authenticationService');
const { hashToken } = require('../../src/services/authSessionService');
const { userAccountService } = require('../../src/services/userAccountService');
const bcrypt = require('bcryptjs');

test.before(async () => {
  assertTestDatabaseEnvironment();
  defineAssociations();
  await sequelize.authenticate();
});
test.after(async () => { await sequelize.close(); });

test('deactivation commits status and refresh-token revocation together, and rolls both back on failure', async () => {
  const user = await User.create({ username: `deactivation_test_${Date.now()}`, password_hash: 'x', is_active: true });
  try {
    const session = await RefreshToken.create({ user_id: user.id, token_hash: `deactivation-test-${user.id}-${Date.now()}`, expires_at: new Date(Date.now() + 3600000) });
    const auditContext = { actor: { type: 'USER', userId: user.id, username: user.username } };
    const failingService = createUserDeactivationService({ revokeSessions: async () => { throw new Error('revocation failed'); } });
    await assert.rejects(failingService.deactivate(user.id, auditContext), /revocation failed/);
    assert.equal((await user.reload()).is_active, true);
    assert.equal((await session.reload()).revoked_at, null);

    await userDeactivationService.deactivate(user.id, auditContext);
    assert.equal((await user.reload()).is_active, false);
    assert.ok((await session.reload()).revoked_at);
  } finally {
    await RefreshToken.destroy({ where: { user_id: user.id } });
    await User.destroy({ where: { id: user.id } });
  }
});

test('refresh on an inactive account commits token revocation before returning an error', async () => {
  const user = await User.create({ username: `inactive_refresh_test_${Date.now()}`, password_hash: 'x', is_active: false });
  try {
    const rawToken = `inactive-refresh-${user.id}-${Date.now()}`;
    const session = await RefreshToken.create({ user_id: user.id, token_hash: hashToken(rawToken), expires_at: new Date(Date.now() + 3600000) });
    await assert.rejects(authenticationService.refresh(rawToken, {}, {}), { code: 'ACCOUNT_INACTIVE' });
    assert.ok((await session.reload()).revoked_at);
  } finally {
    await RefreshToken.destroy({ where: { user_id: user.id } });
    await User.destroy({ where: { id: user.id } });
  }
});

test('managed user password and profile changes commit together, while rejected changes leave both untouched', async () => {
  const username = `managed_user_test_${Date.now()}`;
  const user = await userAccountService.create({ username, email: 'before@example.test', password: 'InitialPass1' });
  try {
    assert.equal(await bcrypt.compare('InitialPass1', (await user.reload()).password_hash), true);
    await assert.rejects(userAccountService.update(user.id, { email: 'after@example.test', password: 'weak', isUpdatingSelf: false }), { code: 'PASSWORD_POLICY_VIOLATION' });
    assert.equal((await user.reload()).email, 'before@example.test');
    await userAccountService.update(user.id, { email: 'after@example.test', password: 'ChangedPass1', oldPassword: 'InitialPass1', isUpdatingSelf: true });
    await user.reload();
    assert.equal(user.email, 'after@example.test');
    assert.equal(await bcrypt.compare('ChangedPass1', user.password_hash), true);
  } finally {
    await User.destroy({ where: { id: user.id } });
  }
});
