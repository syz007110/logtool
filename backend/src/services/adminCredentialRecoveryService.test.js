const test = require('node:test');
const assert = require('node:assert/strict');
const { createAdminCredentialRecoveryService } = require('./adminCredentialRecoveryService');
const { AuthError } = require('./authErrors');

function fixture({ isSuperAdmin = true, username = 'admin', active = true, localLoginEnabled = true, passwordError = null, auditError = null } = {}) {
  const calls = [];
  const user = {
    id: 7, username, is_active: active, local_login_enabled: localLoginEnabled, auth_session_version: 2,
    update: async (changes, options) => { calls.push(['update', changes, options.transaction]); Object.assign(user, changes); }
  };
  const tx = { LOCK: { UPDATE: 'UPDATE' } };
  let inside = false;
  const service = createAdminCredentialRecoveryService({
    transaction: async (work) => { inside = true; try { return await work(tx); } finally { inside = false; } },
    lockInvariant: async (transaction) => { calls.push(['lockInvariant', transaction]); },
    UserModel: { findByPk: async (_id, options) => { calls.push(['find', options.transaction]); return user; } },
    authorization: async (_id, options) => { calls.push(['authorization', options.transaction]); return { isSuperAdmin }; },
    setPassword: async (_id, _password, options) => { calls.push(['password', options.transaction]); if (passwordError) throw passwordError; },
    revokeSessions: async (_id, options) => { calls.push(['revoke', options.transaction]); return 3; },
    audit: { record: async (_context, event, options) => { calls.push(['audit', event, options?.transaction, inside]); if (auditError) throw auditError; } }
  });
  return { service, user, calls, tx };
}

const command = { userId: 7, username: 'admin', password: 'TemporaryPass123', ticketId: 'INC-123', operatorId: 'ops-a' };

test('recovery updates only the selected super administrator and audits with session revocation in one transaction', async () => {
  const { service, user, calls, tx } = fixture();
  const result = await service.recover(command);
  assert.deepEqual(result, { userId: 7, username: 'admin', revokedSessionCount: 3, localLoginEnabledChanged: false });
  assert.equal(user.must_change_password, true);
  assert.equal(user.auth_session_version, 3);
  assert.deepEqual(calls.map(([name]) => name), ['lockInvariant', 'find', 'authorization', 'password', 'update', 'revoke', 'audit']);
  assert.equal(calls.at(-1)[2], tx);
  assert.equal(calls.at(-1)[1].outcome, 'SUCCESS');
  assert.deepEqual(calls.at(-1)[1].details, { ticketId: 'INC-123', operatorId: 'ops-a', revokedSessionCount: 3, localLoginEnabledBefore: true, localLoginEnabledAfter: true });
  assert.equal(JSON.stringify(calls.at(-1)).includes(command.password), false);
});

test('wrong username and non-super-admin targets are refused and audited outside the business transaction', async () => {
  for (const options of [{ username: 'someone-else' }, { isSuperAdmin: false }, { localLoginEnabled: false }]) {
    const { service, calls } = fixture(options);
    await assert.rejects(service.recover(command), AuthError);
    assert.equal(calls.some(([name]) => name === 'password' || name === 'revoke'), false);
    const audit = calls.find(([name]) => name === 'audit');
    assert.equal(audit[1].outcome, 'DENIED');
    assert.equal(audit[2], undefined);
    assert.equal(audit[3], false);
  }
});

test('password policy rejection is audited separately and does not revoke sessions', async () => {
  const { service, calls } = fixture({ passwordError: new AuthError('PASSWORD_POLICY_VIOLATION', 400, 'invalid') });
  await assert.rejects(service.recover(command), { code: 'PASSWORD_POLICY_VIOLATION' });
  assert.equal(calls.some(([name]) => name === 'revoke'), false);
  assert.equal(calls.at(-1)[1].reasonCode, 'PASSWORD_POLICY_VIOLATION');
  assert.equal(calls.at(-1)[3], false);
});

test('disabled local login requires explicit opt-in and records the enabled state in the recovery audit', async () => {
  const { service, user, calls } = fixture({ localLoginEnabled: false });
  await assert.rejects(service.recover(command), { code: 'RECOVERY_LOCAL_LOGIN_DISABLED' });
  assert.equal(user.local_login_enabled, false);
  assert.equal(calls.some(([name]) => name === 'password'), false);
  const result = await service.recover({ ...command, enableLocalLogin: true });
  assert.equal(result.localLoginEnabledChanged, true);
  assert.equal(user.local_login_enabled, true);
  assert.deepEqual(calls.at(-1)[1].details, { ticketId: 'INC-123', operatorId: 'ops-a', revokedSessionCount: 3, localLoginEnabledBefore: false, localLoginEnabledAfter: true });
});

test('audit failure prevents recovery from reporting success', async () => {
  const { service } = fixture({ auditError: new Error('audit unavailable') });
  await assert.rejects(service.recover(command), /audit unavailable/);
});
