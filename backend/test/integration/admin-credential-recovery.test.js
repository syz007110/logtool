const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const path = require('path');
const { spawnSync } = require('node:child_process');
const { sequelize } = require('../../src/models');
const { defineAssociations } = require('../../src/models/associations');
const { assertTestDatabaseEnvironment } = require('../../src/testing/testEnvironment');
const User = require('../../src/models/user');
const Role = require('../../src/models/role');
const UserRole = require('../../src/models/user_role');
const RefreshToken = require('../../src/models/refresh_token');
const AuditLog = require('../../src/models/audit_log');
const { issueTokenPair } = require('../../src/services/authSessionService');
const { adminCredentialRecoveryService } = require('../../src/services/adminCredentialRecoveryService');
const { authenticationService } = require('../../src/services/authenticationService');

test.before(async () => {
  assertTestDatabaseEnvironment();
  defineAssociations();
  await sequelize.authenticate();
});
test.after(async () => { await sequelize.close(); });

test('administrator recovery persists password, forced change, session invalidation and audit atomically', async () => {
  const role = await Role.findOne({ where: { code: 'super_admin' } });
  assert.ok(role);
  const user = await User.create({ username: `recovery_test_${Date.now()}`, password_hash: await bcrypt.hash('OriginalPass123', 4), is_active: true, local_login_enabled: true });
  const ticketId = `RECOVERY-${user.id}-${Date.now()}`;
  try {
    await UserRole.create({ user_id: user.id, role_id: role.id, created_at: new Date() });
    const oldPair = await issueTokenPair({ userId: user.id, username: user.username, rememberMe: false, sessionVersion: 0 });
    const oldClaims = jwt.decode(oldPair.accessToken);
    assert.equal(oldClaims.sessionVersion, 0);

    const result = await adminCredentialRecoveryService.recover({ userId: user.id, username: user.username, password: 'TemporaryPass123', ticketId, operatorId: 'test-operator' });
    assert.ok(result.revokedSessionCount >= 1);
    await user.reload();
    assert.equal(await bcrypt.compare('TemporaryPass123', user.password_hash), true);
    assert.equal(user.must_change_password, true);
    assert.equal(user.auth_session_version, 1);
    await assert.rejects(authenticationService.getAuthenticatedUser(user.id, { tokenVersion: oldClaims.sessionVersion }), { code: 'UNAUTHORIZED' });
    const [refresh] = await RefreshToken.findAll({ where: { user_id: user.id } });
    assert.ok(refresh.revoked_at);
    const audit = await AuditLog.findOne({ where: { event_code: 'AUTH.ADMIN_CREDENTIAL_RECOVERED', target_id: String(user.id) } });
    assert.equal(audit.outcome, 'SUCCESS');
    assert.equal(audit.details.ticketId, ticketId);
    assert.equal(JSON.stringify(audit.details).includes('TemporaryPass123'), false);

    const temporaryPair = await issueTokenPair({ userId: user.id, username: user.username, rememberMe: false, sessionVersion: user.auth_session_version, mustChangePassword: true });
    await assert.rejects(
      authenticationService.completeInitialPassword(user.id, 'PermanentPass123', {}, {}),
      { code: 'UNAUTHORIZED' }
    );
    await authenticationService.completeInitialPassword(
      user.id, 'PermanentPass123', { rawRefreshToken: temporaryPair.refreshToken }, {}
    );
    await user.reload();
    assert.equal(user.must_change_password, false);
    assert.equal(user.auth_session_version, 2);
    await assert.rejects(authenticationService.getAuthenticatedUser(user.id, { tokenVersion: jwt.decode(temporaryPair.accessToken).sessionVersion }), { code: 'UNAUTHORIZED' });
  } finally {
    await AuditLog.destroy({ where: { target_type: 'USER', target_id: String(user.id), event_code: ['AUTH.ADMIN_CREDENTIAL_RECOVERED', 'AUTH.INITIAL_PASSWORD_CHANGED'] } });
    await RefreshToken.destroy({ where: { user_id: user.id } });
    await UserRole.destroy({ where: { user_id: user.id } });
    await User.destroy({ where: { id: user.id } });
  }
});

test('standalone recovery CLI initializes role associations and explicitly enables disabled local login', async () => {
  const role = await Role.findOne({ where: { code: 'super_admin' } });
  const user = await User.create({ username: `recovery_cli_test_${Date.now()}`, password_hash: await bcrypt.hash('OriginalPass123', 4), is_active: true, local_login_enabled: false });
  const ticketId = `RECOVERY-CLI-${user.id}-${Date.now()}`;
  try {
    await UserRole.create({ user_id: user.id, role_id: role.id, created_at: new Date() });
    const result = spawnSync(process.execPath, [
      'src/scripts/recoverAdminCredential.js', '--user-id', String(user.id), '--username', user.username,
      '--ticket', ticketId, '--operator', 'test-operator', '--password-stdin', '--enable-local-login'
    ], {
      cwd: path.resolve(__dirname, '../..'),
      env: { ...process.env, AUTH_ADMIN_RECOVERY_ENABLED: 'true' },
      input: 'TemporaryPass123',
      encoding: 'utf8'
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.includes('TemporaryPass123'), false);
    await user.reload();
    assert.equal(user.auth_session_version, 1);
    assert.equal(user.must_change_password, true);
    assert.equal(user.local_login_enabled, true);
    assert.equal(await bcrypt.compare('TemporaryPass123', user.password_hash), true);
    const audit = await AuditLog.findOne({ where: { event_code: 'AUTH.ADMIN_CREDENTIAL_RECOVERED', target_id: String(user.id) } });
    assert.equal(audit.outcome, 'SUCCESS');
    assert.equal(audit.details.localLoginEnabledBefore, false);
    assert.equal(audit.details.localLoginEnabledAfter, true);
  } finally {
    await AuditLog.destroy({ where: { target_type: 'USER', target_id: String(user.id), event_code: 'AUTH.ADMIN_CREDENTIAL_RECOVERED' } });
    await UserRole.destroy({ where: { user_id: user.id } });
    await User.destroy({ where: { id: user.id } });
  }
});
