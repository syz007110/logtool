const assert = require('node:assert/strict');
const test = require('node:test');
const jwt = require('jsonwebtoken');
const { createApp } = require('../../src/createApp');
const { sequelize } = require('../../src/models');
const { defineAssociations } = require('../../src/models/associations');
const User = require('../../src/models/user');
const Role = require('../../src/models/role');
const UserRole = require('../../src/models/user_role');
const RolePermission = require('../../src/models/role_permission');
const AuditLog = require('../../src/models/audit_log');
const bcrypt = require('bcryptjs');
let server; let baseUrl;
function token(user) { return jwt.sign({ id: user.id, username: user.username }, process.env.JWT_SECRET, { expiresIn: '5m' }); }
async function request(path, { method = 'GET', token: bearer, body } = {}) { const response = await fetch(`${baseUrl}${path}`, { method, headers: { ...(bearer ? { authorization: `Bearer ${bearer}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: response.status, body: (response.headers.get('content-type') || '').includes('json') ? await response.json() : null }; }
async function seed() { await AuditLog.destroy({ where: {} }); const stale = await Role.findOne({ where: { code: 'rbac_test_reader' } }); if (stale) { await UserRole.destroy({ where: { role_id: stale.id } }); await RolePermission.destroy({ where: { role_id: stale.id } }); await stale.destroy(); } await UserRole.destroy({ where: { user_id: [91001, 91002, 92001, 92002] } }); await User.destroy({ where: { id: [91001, 91002, 92001, 92002] } }); const superRole = await Role.findOne({ where: { code: 'super_admin' } }); const userRole = await Role.findOne({ where: { code: 'user' } }); const admin = await User.create({ id: 92001, username: 'rbac-admin', password_hash: 'x' }); const user = await User.create({ id: 92002, username: 'rbac-user', password_hash: 'x' }); await UserRole.bulkCreate([{ user_id: admin.id, role_id: superRole.id, created_at: new Date() }, { user_id: user.id, role_id: userRole.id, created_at: new Date() }]); return { admin, user, userRole }; }
test.before(async () => { defineAssociations(); await sequelize.authenticate(); const app = createApp({ testMode: true }); await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); }); baseUrl = `http://127.0.0.1:${server.address().port}`; });
test.after(async () => { await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); await sequelize.close(); });
test('super administrator creates a custom role and authorization is calculated from role codes', { concurrency: false }, async () => { const { admin, user } = await seed(); const created = await request('/api/roles', { method: 'POST', token: token(admin), body: { code: 'rbac_test_reader', nameZh: '测试读取者', nameEn: 'Test reader', permissionCodes: ['role:read'] } }); assert.equal(created.status, 201); const role = created.body.role; const replaced = await request(`/api/users/${user.id}/roles`, { method: 'PUT', token: token(admin), body: { roleIds: [role.id] } }); assert.equal(replaced.status, 200); const authorization = await request('/api/me/authorization', { token: token(user) }); assert.deepEqual(authorization.body.permissions, ['role:read']); assert.equal(await AuditLog.count({ where: { event_code: 'RBAC.ROLE_CREATED' } }), 1); await UserRole.destroy({ where: { user_id: user.id, role_id: role.id } }); await RolePermission.destroy({ where: { role_id: role.id } }); await Role.destroy({ where: { id: role.id } }); });
test('last active super administrator cannot be demoted', { concurrency: false }, async () => { const { admin, userRole } = await seed(); const response = await request(`/api/users/${admin.id}/roles`, { method: 'PUT', token: token(admin), body: { roleIds: [userRole.id] } }); assert.equal(response.status, 422); assert.equal(response.body.code, 'LAST_SUPER_ADMIN_REQUIRED'); assert.equal(await AuditLog.count({ where: { event_code: 'RBAC.LAST_SUPER_ADMIN_PROTECTED' } }), 1); });

test('role permission update persists only the documented before/after audit fields', { concurrency: false }, async () => {
  const { admin } = await seed();
  const created = await request('/api/roles', {
    method: 'POST', token: token(admin),
    body: { code: 'rbac_test_reader', nameZh: '测试读取者', nameEn: 'Test reader', permissionCodes: ['role:read'] }
  });
  assert.equal(created.status, 201);
  const roleId = created.body.role.id;
  try {
    const updated = await request(`/api/roles/${roleId}`, {
      method: 'PATCH', token: token(admin), body: { permissionCodes: [] }
    });
    assert.equal(updated.status, 200);
    const auditEvent = await AuditLog.findOne({ where: { event_code: 'RBAC.ROLE_PERMISSIONS_UPDATED', target_id: String(roleId) } });
    assert.ok(auditEvent);
    assert.deepEqual(auditEvent.details, {
      before: { permissionCodes: ['role:read'] },
      after: { permissionCodes: [] }
    });
  } finally {
    await RolePermission.destroy({ where: { role_id: roleId } });
    await Role.destroy({ where: { id: roleId } });
  }
});

test('user API creates through the shared password policy and rejects partial profile updates', { concurrency: false }, async () => {
  const { admin } = await seed();
  const username = `api_user_${Date.now()}`;
  let createdUser;
  try {
    const created = await request('/api/users', { method: 'POST', token: token(admin), body: { username, password: 'InitialPass1', email: 'before@example.test' } });
    assert.equal(created.status, 201);
    createdUser = await User.findByPk(created.body.user.id);
    assert.equal(await bcrypt.compare('InitialPass1', createdUser.password_hash), true);
    const wrongOldPassword = await request(`/api/users/${createdUser.id}`, { method: 'PUT', token: token(createdUser), body: { password: 'NewSelfPass1', oldPassword: 'wrong' } });
    assert.equal(wrongOldPassword.status, 400);
    assert.equal(await bcrypt.compare('InitialPass1', (await createdUser.reload()).password_hash), true);
    const rejected = await request(`/api/users/${createdUser.id}`, { method: 'PUT', token: token(admin), body: { email: 'after@example.test', password: 'weak' } });
    assert.equal(rejected.status, 400);
    assert.equal((await createdUser.reload()).email, 'before@example.test');
    const updated = await request(`/api/users/${createdUser.id}`, { method: 'PUT', token: token(admin), body: { email: 'after@example.test', password: 'ChangedPass1' } });
    assert.equal(updated.status, 200);
    await createdUser.reload();
    assert.equal(createdUser.email, 'after@example.test');
    assert.equal(await bcrypt.compare('ChangedPass1', createdUser.password_hash), true);
  } finally {
    if (createdUser) {
      await UserRole.destroy({ where: { user_id: createdUser.id } });
      await createdUser.destroy();
    }
  }
});
