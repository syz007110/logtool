const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../../src/createApp');
const { sequelize } = require('../../src/models');

let server;
let baseUrl;

test.before(async () => {
  const app = createApp({ testMode: true });
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => {
  server.closeAllConnections?.();
  await new Promise((resolve) => server.close(resolve));
  await sequelize.close();
});

test('authentication options are public and do not expose deployment secrets', async () => {
  const response = await fetch(`${baseUrl}/api/auth/login-options`);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.deepEqual(Object.keys(body).sort(), ['dingtalkClientId', 'dingtalkCorpId', 'dingtalkEnabled', 'emergencyLoginEnabled', 'localLoginEnabled']);
  assert.equal(typeof body.dingtalkEnabled, 'boolean');
  assert.equal(typeof body.localLoginEnabled, 'boolean');
  assert.equal(body.emergencyLoginEnabled, true);
});

test('retired authentication routes are no longer registered', async () => {
  for (const path of ['/api/auth/register', '/api/auth/login', '/api/auth/dingtalk/login']) {
    const response = await fetch(`${baseUrl}${path}`, { method: 'POST' });
    assert.equal(response.status, 404, path);
  }
});

test('QR completion page contains no OAuth credentials', async () => {
  const response = await fetch(`${baseUrl}/api/auth/dingtalk/qr/complete`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/html/);
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  assert.match(response.headers.get('content-security-policy'), /default-src 'none'/);
  assert.equal(response.headers.get('set-cookie'), null);
  const body = await response.text();
  assert.match(body, /<h1>电脑端将自动登录<\/h1>/);
  assert.doesNotMatch(body, /可返回钉钉|扫码授权已完成/);
  assert.doesNotMatch(body, /<script|\/login|\/smart-search/i);
  assert.doesNotMatch(body, /authCode|clientSecret|appSecret/);
});

test('QR status requires the initiating browser ticket', async () => {
  const response = await fetch(`${baseUrl}/api/auth/dingtalk/qr/status`);
  assert.equal(response.status, 400);
  assert.equal((await response.json()).code, 'DINGTALK_AUTH_FAILED');
});
