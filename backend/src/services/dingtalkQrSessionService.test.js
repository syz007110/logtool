const test = require('node:test');
const assert = require('node:assert/strict');
const { createDingtalkQrSessionService } = require('./dingtalkQrSessionService');

function fakeCache() {
  const data = new Map();
  const client = {
    async set(key, value) { data.set(key, value); return 'OK'; },
    async get(key) { return data.get(key) || null; },
    async del(key) { data.delete(key); },
    async eval(script, { keys, arguments: args = [] }) {
      const raw = data.get(keys[0]);
      if (!raw) return null;
      const session = JSON.parse(raw);
      if (script.includes("s.status='processing'")) {
        if (session.status !== 'pending') return 0;
        session.status = 'processing';
        data.set(keys[0], JSON.stringify(session));
        return 1;
      }
      if (script.includes("s.status='ready'")) {
        if (session.status !== 'processing') return 0;
        session.status = 'ready';
        session.identity = JSON.parse(args[0]);
        data.set(keys[0], JSON.stringify(session));
        return 1;
      }
      if (session.status !== 'ready' || session.ticketHash !== args[0]) return null;
      data.delete(keys[0]);
      return raw;
    }
  };
  return { isConnected: true, client };
}

const settings = () => ({ corpId: 'ding-corp', appKey: 'internal-key', appSecret: 'internal-secret', webClientId: 'web-client', webClientSecret: 'web-secret', webRedirectUri: 'https://example.test/api/auth/dingtalk/callback', runtimeEnvironment: 'production', qrSessionTtlSeconds: 300 });

test('QR session binds the initiating browser and can be claimed only once', async () => {
  const cache = fakeCache();
  const identity = { corpId: 'ding-corp', userId: 'user-1', unionId: 'union-1', nick: 'User' };
  const service = createDingtalkQrSessionService({ cache, configuration: settings, identityClient: { exchangeWebCode: async () => identity } });
  const { authorizationUrl, ticket } = await service.create(true);
  const url = new URL(authorizationUrl);
  assert.equal(url.searchParams.get('scope'), 'openid corpid');
  assert.equal(url.searchParams.get('client_id'), 'web-client');
  assert.equal(await service.status(ticket).then((result) => result.status), 'pending');
  const forged = `${ticket.slice(0, 65)}${'0'.repeat(64)}`;
  await assert.rejects(service.status(forged));
  await service.callback(url.searchParams.get('state'), 'one-time-code');
  assert.equal(await service.status(ticket).then((result) => result.status), 'ready');
  assert.deepEqual(await service.claim(ticket), { identity, rememberMe: true });
  await assert.rejects(service.claim(ticket));
  await assert.rejects(service.callback(url.searchParams.get('state'), 'replayed-code'));
});

test('QR session permits HTTP callback only outside production', async () => {
  const redirectUri = 'http://10.88.0.2:8080/api/auth/dingtalk/callback';
  const development = createDingtalkQrSessionService({ cache: fakeCache(), configuration: () => ({ ...settings(), runtimeEnvironment: 'development', webRedirectUri: redirectUri }) });
  const { authorizationUrl } = await development.create();
  assert.equal(new URL(authorizationUrl).searchParams.get('redirect_uri'), redirectUri);
  const production = createDingtalkQrSessionService({ cache: fakeCache(), configuration: () => ({ ...settings(), webRedirectUri: redirectUri }) });
  await assert.rejects(production.create(), { code: 'AUTH_CONFIGURATION_INVALID' });
});

test('QR session fails closed without a valid callback and Redis', async () => {
  const noRedis = createDingtalkQrSessionService({ cache: { isConnected: false }, configuration: settings });
  await assert.rejects(noRedis.create(), { code: 'AUTH_CONFIGURATION_INVALID' });
  const invalid = createDingtalkQrSessionService({ cache: fakeCache(), configuration: () => ({ ...settings(), runtimeEnvironment: 'development', webRedirectUri: 'javascript:alert(1)' }) });
  await assert.rejects(invalid.create(), { code: 'AUTH_CONFIGURATION_INVALID' });
});
