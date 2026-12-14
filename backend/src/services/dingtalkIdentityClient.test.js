const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createDingtalkIdentityClient, requestJson, safeDiagnosticRecord } = require('./dingtalkIdentityClient');

const configuration = () => ({
  corpId: 'test-corp',
  appKey: 'test-app-key',
  appSecret: 'test-app-secret',
  webClientId: 'test-app-key',
  webClientSecret: 'test-app-secret'
});

test('DingTalk diagnostics keep only allowlisted stages, reasons and numeric codes', () => {
  assert.deepEqual(safeDiagnosticRecord('WEB_USER_TOKEN', 'PROVIDER_HTTP_ERROR', { httpStatus: 401, providerCode: '40035', authCode: 'one-time-code', token: 'secret-token' }), {
    stage: 'WEB_USER_TOKEN', reason: 'PROVIDER_HTTP_ERROR', httpStatus: 401, providerCode: 40035
  });
  assert.deepEqual(safeDiagnosticRecord('secret-stage', 'secret-reason', { httpStatus: '401', providerCode: 'authCode=secret' }), {
    stage: 'UNKNOWN', reason: 'INVALID_RESPONSE'
  });
});

test('DingTalk HTTP errors report only status and numeric provider code', async () => {
  const records = [];
  const transport = {
    request(_url, _options, onResponse) {
      const req = new EventEmitter();
      req.write = () => {};
      req.end = () => {
        const response = new EventEmitter();
        response.statusCode = 401;
        response.setEncoding = () => {};
        queueMicrotask(() => {
          onResponse(response);
          response.emit('data', JSON.stringify({ errcode: 40035, errmsg: 'secret-token and one-time-code' }));
          response.emit('end');
        });
      };
      return req;
    }
  };
  await assert.rejects(requestJson('https://api.dingtalk.com/v1.0/oauth2/userAccessToken', { stage: 'WEB_USER_TOKEN', diagnosticSink: (record) => records.push(record), transport }), { code: 'DINGTALK_AUTH_FAILED' });
  assert.deepEqual(records, [{ stage: 'WEB_USER_TOKEN', reason: 'PROVIDER_HTTP_ERROR', httpStatus: 401, providerCode: 40035 }]);
  assert.doesNotMatch(JSON.stringify(records), /one-time-code|secret-token/);
});

test('Web token exchange failure reports its stage without credentials or provider message', async () => {
  const records = [];
  const client = createDingtalkIdentityClient({
    configuration,
    request: async () => ({ errcode: 40035, errmsg: 'secret-token and one-time-code' }),
    diagnosticSink: (record) => records.push(record)
  });
  await assert.rejects(client.exchangeWebCode('one-time-code'), { code: 'DINGTALK_AUTH_FAILED' });
  assert.deepEqual(records, [{ stage: 'WEB_USER_TOKEN', reason: 'MISSING_DATA', providerCode: 40035 }]);
  assert.doesNotMatch(JSON.stringify(records), /one-time-code|secret-token|test-app-secret/);
});

test('Web profile failure reports its stage while preserving the external error contract', async () => {
  const records = [];
  const stages = [];
  const client = createDingtalkIdentityClient({
    configuration,
    request: async (_url, options) => {
      stages.push(options.stage);
      return options.stage === 'WEB_USER_TOKEN' ? { accessToken: 'secret-token', corpId: 'test-corp' } : {};
    },
    diagnosticSink: (record) => records.push(record)
  });
  await assert.rejects(client.exchangeWebCode('one-time-code'), { code: 'DINGTALK_AUTH_FAILED', status: 400 });
  assert.deepEqual(stages, ['WEB_USER_TOKEN', 'WEB_PROFILE']);
  assert.deepEqual(records, [{ stage: 'WEB_PROFILE', reason: 'MISSING_DATA' }]);
});

test('Web identity exchange still succeeds without diagnostic output', async () => {
  const records = [];
  const client = createDingtalkIdentityClient({
    configuration,
    request: async (_url, options) => {
      switch (options.stage) {
        case 'WEB_USER_TOKEN': return { accessToken: 'secret-token', corpId: 'test-corp' };
        case 'WEB_PROFILE': return { unionId: 'test-union', nick: 'Test' };
        case 'INTERNAL_APP_TOKEN': return { errcode: 0, access_token: 'secret-app-token' };
        case 'WEB_MEMBER_LOOKUP': return { errcode: 0, result: { userid: 'test-user' } };
        default: throw new Error('unexpected stage');
      }
    },
    diagnosticSink: (record) => records.push(record)
  });
  assert.deepEqual(await client.exchangeWebCode('one-time-code'), { corpId: 'test-corp', userId: 'test-user', unionId: 'test-union', nick: 'Test' });
  assert.deepEqual(records, []);
});

test('Internal app identity uses app-scoped membership instead of expecting corpId in code response', async () => {
  const records = [];
  const stages = [];
  const client = createDingtalkIdentityClient({
    configuration,
    request: async (_url, options) => {
      stages.push(options.stage);
      switch (options.stage) {
        case 'INTERNAL_APP_TOKEN': return { errcode: 0, access_token: 'secret-app-token' };
        case 'INTERNAL_USER_IDENTITY': return { errcode: 0, result: { userid: 'test-user', unionid: 'test-union', name: 'Test' } };
        case 'INTERNAL_MEMBER_LOOKUP':
          assert.deepEqual(options.body, { unionid: 'test-union' });
          return { errcode: 0, result: { userid: 'test-user' } };
        default: throw new Error('unexpected stage');
      }
    },
    diagnosticSink: (record) => records.push(record)
  });
  assert.deepEqual(await client.exchangeInternalCode('one-time-code'), { corpId: 'test-corp', userId: 'test-user', unionId: 'test-union', nick: 'Test' });
  assert.deepEqual(stages, ['INTERNAL_APP_TOKEN', 'INTERNAL_USER_IDENTITY', 'INTERNAL_MEMBER_LOOKUP']);
  assert.deepEqual(records, []);
});

test('Internal app identity rejects an inconsistent membership response', async () => {
  const records = [];
  const client = createDingtalkIdentityClient({
    configuration,
    request: async (_url, options) => {
      switch (options.stage) {
        case 'INTERNAL_APP_TOKEN': return { errcode: 0, access_token: 'secret-app-token' };
        case 'INTERNAL_USER_IDENTITY': return { errcode: 0, result: { userid: 'test-user', unionid: 'test-union' } };
        case 'INTERNAL_MEMBER_LOOKUP': return { errcode: 0, result: { userid: 'different-user' } };
        default: throw new Error('unexpected stage');
      }
    },
    diagnosticSink: (record) => records.push(record)
  });
  await assert.rejects(client.exchangeInternalCode('one-time-code'), { code: 'DINGTALK_CORP_FORBIDDEN', status: 403 });
  assert.deepEqual(records, [{ stage: 'INTERNAL_MEMBER_LOOKUP', reason: 'IDENTITY_MISMATCH' }]);
});

test('Internal app identity rejects a failed enterprise membership lookup', async () => {
  const records = [];
  const client = createDingtalkIdentityClient({
    configuration,
    request: async (_url, options) => {
      switch (options.stage) {
        case 'INTERNAL_APP_TOKEN': return { errcode: 0, access_token: 'secret-app-token' };
        case 'INTERNAL_USER_IDENTITY': return { errcode: 0, result: { userid: 'test-user', unionid: 'test-union' } };
        case 'INTERNAL_MEMBER_LOOKUP': return { errcode: 88, result: null, errmsg: 'sensitive provider message' };
        default: throw new Error('unexpected stage');
      }
    },
    diagnosticSink: (record) => records.push(record)
  });
  await assert.rejects(client.exchangeInternalCode('one-time-code'), { code: 'DINGTALK_CORP_FORBIDDEN', status: 403 });
  assert.deepEqual(records, [{ stage: 'INTERNAL_MEMBER_LOOKUP', reason: 'PROVIDER_REJECTED', providerCode: 88 }]);
  assert.doesNotMatch(JSON.stringify(records), /sensitive provider message|one-time-code|test-union|test-user/);
});

test('Internal app identity rejects a conflicting corpId when a provider does return one', async () => {
  const stages = [];
  const client = createDingtalkIdentityClient({
    configuration,
    request: async (_url, options) => {
      stages.push(options.stage);
      if (options.stage === 'INTERNAL_APP_TOKEN') return { errcode: 0, access_token: 'secret-app-token' };
      if (options.stage === 'INTERNAL_USER_IDENTITY') return { errcode: 0, result: { userid: 'test-user', unionid: 'test-union', corp_id: 'other-corp' } };
      throw new Error('membership must not be queried after enterprise mismatch');
    },
    diagnosticSink: () => {}
  });
  await assert.rejects(client.exchangeInternalCode('one-time-code'), { code: 'DINGTALK_CORP_FORBIDDEN', status: 403 });
  assert.deepEqual(stages, ['INTERNAL_APP_TOKEN', 'INTERNAL_USER_IDENTITY']);
});

test('Internal app identity fails closed without a configured target enterprise', async () => {
  const stages = [];
  const client = createDingtalkIdentityClient({
    configuration: () => ({ ...configuration(), corpId: null }),
    request: async (_url, options) => { stages.push(options.stage); return {}; },
    diagnosticSink: () => {}
  });
  await assert.rejects(client.exchangeInternalCode('one-time-code'), { code: 'DINGTALK_AUTH_FAILED' });
  assert.deepEqual(stages, []);
});
