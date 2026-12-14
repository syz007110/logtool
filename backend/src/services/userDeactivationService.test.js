const test = require('node:test');
const assert = require('node:assert/strict');
const { createUserDeactivationService } = require('./userDeactivationService');

test('deactivation revokes refresh sessions in the same transaction', async () => {
  const tx = { LOCK: { UPDATE: 'UPDATE' } };
  const calls = [];
  const context = { actor: { type: 'USER', userId: 7 } };
  const service = createUserDeactivationService({
    transaction: async (work) => work(tx),
    assertCanDeactivate: async (id, action, auditContext, transaction) => { calls.push(['guard', id, action, auditContext, transaction]); },
    UserModel: { findByPk: async (id, options) => {
      calls.push(['lookup', id, options.transaction]);
      return { update: async (values, updateOptions) => calls.push(['update', values, updateOptions.transaction]) };
    } },
    revokeSessions: async (id, options) => calls.push(['revoke', id, options.transaction])
  });

  await service.deactivate(42, context);
  assert.deepEqual(calls.map((call) => call[0]), ['guard', 'lookup', 'update', 'revoke']);
  assert.deepEqual(calls[0], ['guard', 42, 'deactivate_user', context, tx]);
  assert.deepEqual(calls[2], ['update', { is_active: false }, tx]);
  assert.deepEqual(calls[3], ['revoke', 42, tx]);
});

test('revocation failure rejects the deactivation transaction', async () => {
  const failure = new Error('refresh token update failed');
  let committed = false;
  const service = createUserDeactivationService({
    transaction: async (work) => { await work({ LOCK: { UPDATE: 'UPDATE' } }); committed = true; },
    assertCanDeactivate: async () => {},
    UserModel: { findByPk: async () => ({ update: async () => {} }) },
    revokeSessions: async () => { throw failure; }
  });
  await assert.rejects(service.deactivate(42, {}), failure);
  assert.equal(committed, false);
});
