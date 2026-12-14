const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const { createAuthenticationService } = require('./authenticationService');
const { AuthError } = require('./authErrors');

const context = { requestId: 'transaction-test', actor: { type: 'ANONYMOUS', userId: null, username: null } };
const user = { id: 41, username: 'inactive-user', is_active: false, must_change_password: true };
const configuration = () => ({ dingtalkCorpId: 'corp-1', dingtalkEnabled: true });

test('emergency entry ignores rememberMe while normal login follows the requested duration', async () => {
  const admin = { id: 41, username: 'admin', password_hash: await bcrypt.hash('ValidPassword123', 4), is_active: true, local_login_enabled: true, must_change_password: false };
  const issued = [];
  const service = createAuthenticationService({
    configuration: () => ({ localLoginEnabled: true }),
    transaction: async (work) => work({}),
    UserModel: { findOne: async () => admin },
    authorization: async () => ({ roles: ['super_admin'], permissions: [], isSuperAdmin: true }),
    loginGuard: { normalizedUsername: (name) => name, assertCanAttempt: async () => ({ captchaRequired: false }), clearFailures: async () => {} },
    sessionService: {
      parseRememberMe: (value) => value === true,
      getEmergencyTtlMs: () => 2 * 60 * 60 * 1000,
      issueTokenPair: async (args) => { issued.push(args); return { accessToken: 'access-token' }; }
    },
    audit: { record: async () => {} }
  });
  const command = { username: 'admin', password: 'ValidPassword123', rememberMe: true };
  await service.loginEmergency(command, context);
  await service.loginLocal(command, context);
  assert.equal(issued[0].rememberMe, false);
  assert.equal(issued[0].sessionTtlMs, 2 * 60 * 60 * 1000);
  assert.equal(issued[1].rememberMe, true);
  assert.equal(issued[1].sessionTtlMs, undefined);
});

function trackedTransaction() {
  const state = { inside: false, committed: false, rolledBack: false };
  const transaction = async (work) => {
    state.inside = true;
    try {
      const result = await work({ LOCK: { UPDATE: 'UPDATE' } });
      state.committed = true;
      return result;
    } catch (error) {
      state.rolledBack = true;
      throw error;
    } finally { state.inside = false; }
  };
  return { state, transaction };
}

test('inactive DingTalk login writes DENIED audit after the business transaction', async () => {
  const { state, transaction } = trackedTransaction();
  const events = [];
  const service = createAuthenticationService({
    transaction, configuration,
    identityResolver: async () => ({ user, created: false }),
    audit: { record: async (_context, event, options) => { events.push({ event, options, inside: state.inside }); } }
  });
  await assert.rejects(service.completeDingtalkLogin({ corpId: 'corp-1' }, {}, context), { code: 'ACCOUNT_INACTIVE' });
  assert.equal(state.rolledBack, true);
  assert.equal(events.length, 1);
  assert.equal(events[0].event.outcome, 'DENIED');
  assert.equal(events[0].event.reasonCode, 'ACCOUNT_INACTIVE');
  assert.equal(events[0].inside, false);
  assert.equal(events[0].options, undefined);
});

test('DingTalk identity rejection is audited after transaction rollback', async () => {
  const { state, transaction } = trackedTransaction();
  const events = [];
  const service = createAuthenticationService({
    transaction, configuration,
    identityResolver: async () => { throw new AuthError('DINGTALK_CORP_FORBIDDEN', 403, 'forbidden'); },
    audit: { record: async (_context, event) => { events.push({ event, inside: state.inside }); } }
  });
  await assert.rejects(service.completeDingtalkLogin({}, {}, context), { code: 'DINGTALK_CORP_FORBIDDEN' });
  assert.equal(state.rolledBack, true);
  assert.equal(events.length, 1);
  assert.equal(events[0].inside, false);
  assert.equal(events[0].event.reasonCode, 'DINGTALK_CORP_FORBIDDEN');
});

test('in-app identity mismatch rejects login and records a denied audit without issuing a session', async () => {
  const events = [];
  let issued = false;
  const service = createAuthenticationService({
    configuration,
    identityClient: { exchangeInternalCode: async () => { throw new AuthError('DINGTALK_CORP_FORBIDDEN', 403, 'forbidden'); } },
    sessionService: { issueTokenPair: async () => { issued = true; } },
    audit: { record: async (_context, event) => { events.push(event); } }
  });
  await assert.rejects(service.loginDingtalk({ authCode: 'one-time-code' }, context), { code: 'DINGTALK_CORP_FORBIDDEN' });
  assert.equal(issued, false);
  assert.deepEqual(events.map(({ eventCode, outcome, reasonCode }) => ({ eventCode, outcome, reasonCode })), [
    { eventCode: 'AUTH.DINGTALK_LOGIN', outcome: 'DENIED', reasonCode: 'DINGTALK_CORP_FORBIDDEN' }
  ]);
});

test('DingTalk nickname is only a display name; username remains the stable account identifier', async () => {
  const dingtalkUser = { id: 42, username: 'dd_01EXAMPLE', dingtalk_nick: '小钉', email: null, is_active: true, must_change_password: false };
  const authorization = { roles: [], permissions: [], isSuperAdmin: false };
  const service = createAuthenticationService({
    configuration,
    transaction: async (work) => work({}),
    UserModel: { findByPk: async () => dingtalkUser },
    identityResolver: async () => ({ user: dingtalkUser, created: false }),
    authorization: async () => authorization,
    sessionService: { parseRememberMe: () => false, issueTokenPair: async () => ({ accessToken: 'access-token' }) },
    audit: { record: async () => {} }
  });
  const login = await service.completeDingtalkLogin({ corpId: 'corp-1' }, {}, context);
  assert.equal(login.user.username, 'dd_01EXAMPLE');
  assert.equal(login.user.displayName, '小钉');
  assert.equal((await service.getAuthenticatedUser(42)).displayName, '小钉');
  dingtalkUser.dingtalk_nick = '  ';
  assert.equal((await service.getAuthenticatedUser(42)).displayName, 'dd_01EXAMPLE');
});

test('invalid initial password is audited after rollback', async () => {
  const { state, transaction } = trackedTransaction();
  const events = [];
  const service = createAuthenticationService({
    transaction,
    UserModel: { findByPk: async () => user },
    sessionService: { findRefreshToken: async () => ({ user_id: user.id, revoked_at: null, expires_at: new Date(Date.now() + 60000) }) },
    credentialService: { setLocalPassword: async () => { throw new AuthError('PASSWORD_POLICY_VIOLATION', 400, 'invalid'); } },
    audit: { record: async (_context, event, options) => { events.push({ event, options, inside: state.inside }); } }
  });
  await assert.rejects(service.completeInitialPassword(user.id, 'weak', { rawRefreshToken: 'current-token' }, context), { code: 'PASSWORD_POLICY_VIOLATION' });
  assert.equal(state.rolledBack, true);
  assert.equal(events.length, 1);
  assert.equal(events[0].inside, false);
  assert.equal(events[0].options, undefined);
  assert.equal(events[0].event.outcome, 'DENIED');
});

test('inactive refresh commits revocation before returning ACCOUNT_INACTIVE', async () => {
  const { state, transaction } = trackedTransaction();
  const calls = [];
  const service = createAuthenticationService({
    transaction,
    UserModel: { findByPk: async () => user },
    sessionService: {
      findRefreshToken: async () => ({ user_id: user.id, revoked_at: null, expires_at: new Date(Date.now() + 60000) }),
      revokeUserSessions: async (id, options) => { calls.push({ id, options, inside: state.inside }); }
    }
  });
  await assert.rejects(service.refresh('old-token', {}, context), { code: 'ACCOUNT_INACTIVE' });
  assert.equal(state.committed, true);
  assert.equal(state.rolledBack, false);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].inside, true);
  assert.equal(calls[0].id, user.id);
  assert.ok(calls[0].options.transaction);
});

test('old access-token version is rejected after credential recovery', async () => {
  const service = createAuthenticationService({
    UserModel: { findByPk: async () => ({ id: 41, username: 'admin', is_active: true, auth_session_version: 3 }) },
    authorization: async () => ({ roles: ['super_admin'], isSuperAdmin: true, permissions: [] })
  });
  await assert.rejects(service.getAuthenticatedUser(41, { tokenVersion: 2 }), { code: 'UNAUTHORIZED' });
  assert.equal((await service.getAuthenticatedUser(41, { tokenVersion: 3 })).username, 'admin');
});

test('completing the temporary password rotates access-token version again', async () => {
  const admin = { id: 41, username: 'admin', must_change_password: true, auth_session_version: 3, update: async (values) => Object.assign(admin, values) };
  let issuedVersion;
  let revoked = false;
  const service = createAuthenticationService({
    transaction: async (work) => work({ LOCK: { UPDATE: 'UPDATE' } }),
    UserModel: { findByPk: async () => admin },
    credentialService: { setLocalPassword: async () => { admin.must_change_password = false; } },
    sessionService: { findRefreshToken: async () => ({ user_id: admin.id, remember_me: false, revoked_at: null, expires_at: new Date(Date.now() + 60000) }), revokeUserSessions: async () => { revoked = true; }, issueTokenPair: async (args) => { issuedVersion = args.sessionVersion; return { accessToken: 'new-token' }; } },
    audit: { record: async () => {} }
  });
  const result = await service.completeInitialPassword(admin.id, 'NewPassword123', { rawRefreshToken: 'current-token' }, context);
  assert.equal(result.token, 'new-token');
  assert.equal(revoked, true);
  assert.equal(admin.auth_session_version, 4);
  assert.equal(issuedVersion, 4);
});
