const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const { createUserAccountService } = require('./userAccountService');
const { setLocalPassword } = require('./credentialService');

function fixture({ passwordHash = null } = {}) {
  const calls = [];
  const tx = { LOCK: { UPDATE: 'UPDATE' } };
  const user = { id: 7, username: 'testuser', password_hash: passwordHash, update: async (values, options) => { calls.push(['update', values, options.transaction]); Object.assign(user, values); } };
  const UserModel = {
    findOne: async () => null,
    create: async (values, options) => { calls.push(['create', values, options.transaction]); return user; },
    findByPk: async (_, options) => { calls.push(['find', options.transaction]); return user; }
  };
  const service = createUserAccountService({
    transaction: async (work) => work(tx), UserModel,
    assignRole: async (_, options) => calls.push(['role', options.transaction]),
    deactivateUser: async (_, __, options) => calls.push(['deactivate', options.transaction])
  });
  return { service, user, calls, tx };
}

test('managed user creation hashes through the shared credential service and assigns role in one transaction', async () => {
  const { service, user, calls, tx } = fixture();
  await service.create({ username: 'testuser', email: 'user@example.test', password: 'ValidPass1' });
  assert.equal(calls[0][1].password_hash, null);
  assert.equal(calls[0][2], tx);
  assert.equal(calls.at(-1)[0], 'role');
  assert.equal(calls.at(-1)[1], tx);
  assert.equal(await bcrypt.compare('ValidPass1', user.password_hash), true);
});

test('invalid password rejects before role assignment and never writes profile fields', async () => {
  const { service, calls } = fixture();
  await assert.rejects(service.create({ username: 'testuser', password: 'weak' }), { code: 'PASSWORD_POLICY_VIOLATION' });
  assert.equal(calls.some(([name]) => name === 'role' || name === 'update'), false);
  const { service: updateService, calls: updateCalls } = fixture();
  await assert.rejects(updateService.update(7, { email: 'changed@example.test', password: 'weak', isUpdatingSelf: false }), { code: 'PASSWORD_POLICY_VIOLATION' });
  assert.equal(updateCalls.some(([name]) => name === 'update'), false);
});

test('duplicate username is rejected by the account service before any write', async () => {
  const duplicateService = createUserAccountService({
    transaction: async (work) => work({ LOCK: { UPDATE: 'UPDATE' } }),
    UserModel: { findOne: async () => ({ id: 9 }), create: async () => { throw new Error('unexpected create'); } }
  });
  await assert.rejects(duplicateService.create({ username: 'testuser', password: 'ValidPass1' }), { code: 'USERNAME_EXISTS' });
});

test('self password change requires the correct current password before any update', async () => {
  const hash = await bcrypt.hash('OldPass123', 4);
  const { service, user, calls } = fixture({ passwordHash: hash });
  await assert.rejects(service.update(7, { password: 'NewPass123', email: 'changed@example.test', isUpdatingSelf: true }), { code: 'OLD_PASSWORD_REQUIRED' });
  await assert.rejects(service.update(7, { password: 'NewPass123', oldPassword: 'wrong', isUpdatingSelf: true }), { code: 'OLD_PASSWORD_INCORRECT' });
  assert.equal(calls.some(([name]) => name === 'update'), false);
  await service.update(7, { password: 'NewPass123', oldPassword: 'OldPass123', isUpdatingSelf: true });
  assert.equal(await bcrypt.compare('NewPass123', user.password_hash), true);
});

test('deactivation joins the same transaction as profile and credential updates', async () => {
  const { service, calls, tx } = fixture();
  await service.update(7, { email: 'changed@example.test', isActive: false, auditContext: {} });
  assert.equal(calls.find(([name]) => name === 'deactivate')[1], tx);
  assert.ok(calls.findIndex(([name]) => name === 'deactivate') < calls.findIndex(([name]) => name === 'find'));
  assert.equal(calls.find(([name, values]) => name === 'update' && values.email)[2], tx);
});

test('shared password setter clears forced-change state', async () => {
  const user = { id: 7, username: 'testuser', update: async (values) => Object.assign(user, values) };
  await setLocalPassword(7, 'ValidPass1', { UserModel: { findByPk: async () => user } });
  assert.equal(user.must_change_password, false);
  assert.equal(await bcrypt.compare('ValidPass1', user.password_hash), true);
});
