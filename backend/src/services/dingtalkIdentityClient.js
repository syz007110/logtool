const https = require('https');
const { URL } = require('url');
const { AuthError } = require('./authErrors');
const { getDingtalkConfig } = require('../config/dingtalk');

const DINGTALK_HOSTS = new Set(['oapi.dingtalk.com', 'api.dingtalk.com']);
const REQUEST_TIMEOUT_MS = 8000;
const STAGES = new Set(['INTERNAL_APP_TOKEN', 'INTERNAL_USER_IDENTITY', 'INTERNAL_MEMBER_LOOKUP', 'WEB_USER_TOKEN', 'WEB_PROFILE', 'WEB_MEMBER_LOOKUP']);
const REASONS = new Set(['CONFIG_INVALID', 'PROVIDER_HTTP_ERROR', 'INVALID_RESPONSE', 'NETWORK_ERROR', 'TIMEOUT', 'MISSING_DATA', 'CORP_MISMATCH', 'IDENTITY_MISMATCH', 'PROVIDER_REJECTED']);

function safeProviderCode(value) {
  const candidate = value?.errcode ?? value?.code ?? value?.errorCode;
  if (Number.isSafeInteger(candidate) && Math.abs(candidate) <= 999999999) return candidate;
  if (typeof candidate === 'string' && /^-?\d{1,9}$/.test(candidate)) return Number(candidate);
  return null;
}

function safeDiagnosticRecord(stage, reason, { httpStatus, providerCode } = {}) {
  const record = {
    stage: STAGES.has(stage) ? stage : 'UNKNOWN',
    reason: REASONS.has(reason) ? reason : 'INVALID_RESPONSE'
  };
  if (Number.isInteger(httpStatus) && httpStatus >= 100 && httpStatus <= 599) record.httpStatus = httpStatus;
  const code = safeProviderCode({ code: providerCode });
  if (code !== null) record.providerCode = code;
  return record;
}

function defaultDiagnosticSink(record) {
  console.warn('[dingtalk-auth]', JSON.stringify(record));
}

function emitDiagnostic(sink, stage, reason, details) {
  try { sink(safeDiagnosticRecord(stage, reason, details)); } catch (_) { /* Diagnostics must not alter authentication results. */ }
}

function requestJson(urlString, { method = 'GET', body, headers = {}, stage, diagnosticSink = defaultDiagnosticSink, transport = https } = {}) {
  const url = new URL(urlString);
  if (url.protocol !== 'https:' || !DINGTALK_HOSTS.has(url.hostname)) throw new AuthError('DINGTALK_AUTH_FAILED', 400, '钉钉登录失败');
  const payload = body == null ? null : JSON.stringify(body);
  return new Promise((resolve, reject) => {
    let timedOut = false;
    const req = transport.request(url, { method, timeout: REQUEST_TIMEOUT_MS, headers: { ...headers, ...(payload ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) } : {}) } }, (res) => {
      let responseText = '';
      res.setEncoding('utf8');
      res.on('data', (part) => { responseText += part; });
      res.on('end', () => {
        let response;
        try { response = JSON.parse(responseText); } catch (_) { response = null; }
        if (res.statusCode < 200 || res.statusCode >= 300) {
          emitDiagnostic(diagnosticSink, stage, 'PROVIDER_HTTP_ERROR', { httpStatus: res.statusCode, providerCode: safeProviderCode(response) });
          return reject(new AuthError('DINGTALK_AUTH_FAILED', 400, '钉钉登录失败'));
        }
        if (!response || typeof response !== 'object') {
          emitDiagnostic(diagnosticSink, stage, 'INVALID_RESPONSE', { httpStatus: res.statusCode });
          return reject(new AuthError('DINGTALK_AUTH_FAILED', 400, '钉钉登录失败'));
        }
        resolve(response);
      });
    });
    req.on('timeout', () => { timedOut = true; req.destroy(new Error('timeout')); });
    req.on('error', () => {
      emitDiagnostic(diagnosticSink, stage, timedOut ? 'TIMEOUT' : 'NETWORK_ERROR');
      reject(new AuthError('DINGTALK_AUTH_FAILED', 400, '钉钉登录失败'));
    });
    if (payload) req.write(payload);
    req.end();
  });
}

async function getInternalAccessToken({ appKey, appSecret }, { request = requestJson, diagnosticSink = defaultDiagnosticSink } = {}) {
  if (!appKey || !appSecret) {
    emitDiagnostic(diagnosticSink, 'INTERNAL_APP_TOKEN', 'CONFIG_INVALID');
    throw new AuthError('DINGTALK_AUTH_FAILED', 400, '钉钉登录未配置');
  }
  const url = `https://oapi.dingtalk.com/gettoken?appkey=${encodeURIComponent(appKey)}&appsecret=${encodeURIComponent(appSecret)}`;
  const response = await request(url, { stage: 'INTERNAL_APP_TOKEN', diagnosticSink });
  if (response.errcode !== 0 || !response.access_token) {
    emitDiagnostic(diagnosticSink, 'INTERNAL_APP_TOKEN', 'PROVIDER_REJECTED', { providerCode: safeProviderCode(response) });
    throw new AuthError('DINGTALK_AUTH_FAILED', 400, '钉钉登录失败');
  }
  return response.access_token;
}

async function exchangeInternalAuthCode(authCode, config = getDingtalkConfig(), options = {}) {
  const { request = requestJson, diagnosticSink = defaultDiagnosticSink } = options;
  if (!config.corpId || !config.appKey || !config.appSecret) {
    emitDiagnostic(diagnosticSink, 'INTERNAL_APP_TOKEN', 'CONFIG_INVALID');
    throw new AuthError('DINGTALK_AUTH_FAILED', 400, '钉钉登录未配置');
  }
  if (!authCode || String(authCode).length > 4096) {
    emitDiagnostic(diagnosticSink, 'INTERNAL_USER_IDENTITY', 'MISSING_DATA');
    throw new AuthError('DINGTALK_AUTH_FAILED', 400, '钉钉登录失败');
  }
  const accessToken = await getInternalAccessToken({ appKey: config.appKey, appSecret: config.appSecret }, options);
  const response = await request(`https://oapi.dingtalk.com/topapi/v2/user/getuserinfo?access_token=${encodeURIComponent(accessToken)}`, { method: 'POST', body: { code: String(authCode) }, stage: 'INTERNAL_USER_IDENTITY', diagnosticSink });
  const result = response.result || {};
  const userId = result.userid || result.userId;
  const unionId = result.unionid || result.unionId;
  if (response.errcode !== 0 || !userId || !unionId) {
    emitDiagnostic(diagnosticSink, 'INTERNAL_USER_IDENTITY', 'MISSING_DATA', { providerCode: safeProviderCode(response) });
    throw new AuthError('DINGTALK_AUTH_FAILED', 400, '钉钉登录失败');
  }
  const returnedCorpId = result.corp_id || result.corpId;
  if (returnedCorpId && returnedCorpId !== config.corpId) {
    emitDiagnostic(diagnosticSink, 'INTERNAL_USER_IDENTITY', 'CORP_MISMATCH');
    throw new AuthError('DINGTALK_CORP_FORBIDDEN', 403, '钉钉登录失败');
  }
  // This API does not return corpId. The server-side app credentials are bound to
  // the configured enterprise; cross-check membership with that same app token.
  const member = await request(`https://oapi.dingtalk.com/topapi/user/getbyunionid?access_token=${encodeURIComponent(accessToken)}`, { method: 'POST', body: { unionid: unionId }, stage: 'INTERNAL_MEMBER_LOOKUP', diagnosticSink });
  const memberUserId = member.result?.userid || member.result?.userId;
  if (member.errcode !== 0 || !memberUserId) {
    emitDiagnostic(diagnosticSink, 'INTERNAL_MEMBER_LOOKUP', 'PROVIDER_REJECTED', { providerCode: safeProviderCode(member) });
    throw new AuthError('DINGTALK_CORP_FORBIDDEN', 403, '钉钉登录失败');
  }
  if (memberUserId !== userId) {
    emitDiagnostic(diagnosticSink, 'INTERNAL_MEMBER_LOOKUP', 'IDENTITY_MISMATCH');
    throw new AuthError('DINGTALK_CORP_FORBIDDEN', 403, '钉钉登录失败');
  }
  return { corpId: config.corpId, userId, unionId, nick: result.name || result.nick || '' };
}

async function exchangeWebAuthCode(authCode, config = getDingtalkConfig(), options = {}) {
  const { request = requestJson, diagnosticSink = defaultDiagnosticSink } = options;
  if (!authCode || String(authCode).length > 4096 || !config.webClientId || !config.webClientSecret || !config.corpId) {
    emitDiagnostic(diagnosticSink, 'WEB_USER_TOKEN', 'CONFIG_INVALID');
    throw new AuthError('DINGTALK_AUTH_FAILED', 400, '钉钉登录失败');
  }
  const token = await request('https://api.dingtalk.com/v1.0/oauth2/userAccessToken', {
    method: 'POST', body: { clientId: config.webClientId, clientSecret: config.webClientSecret, code: String(authCode), grantType: 'authorization_code' }, stage: 'WEB_USER_TOKEN', diagnosticSink
  });
  if (!token.accessToken) {
    emitDiagnostic(diagnosticSink, 'WEB_USER_TOKEN', 'MISSING_DATA', { providerCode: safeProviderCode(token) });
    throw new AuthError('DINGTALK_AUTH_FAILED', 400, '钉钉登录失败');
  }
  // The corpid scope is mandatory: an unverified unionId is not an enterprise identity.
  if (token.corpId !== config.corpId) {
    emitDiagnostic(diagnosticSink, 'WEB_USER_TOKEN', 'CORP_MISMATCH');
    throw new AuthError('DINGTALK_CORP_FORBIDDEN', 403, '钉钉登录失败');
  }
  const profile = await request('https://api.dingtalk.com/v1.0/contact/users/me', { headers: { 'x-acs-dingtalk-access-token': token.accessToken }, stage: 'WEB_PROFILE', diagnosticSink });
  if (!profile.unionId) {
    emitDiagnostic(diagnosticSink, 'WEB_PROFILE', 'MISSING_DATA', { providerCode: safeProviderCode(profile) });
    throw new AuthError('DINGTALK_AUTH_FAILED', 400, '钉钉登录失败');
  }
  const internalToken = await getInternalAccessToken({ appKey: config.appKey, appSecret: config.appSecret }, options);
  const member = await request(`https://oapi.dingtalk.com/topapi/user/getbyunionid?access_token=${encodeURIComponent(internalToken)}`, { method: 'POST', body: { unionid: profile.unionId }, stage: 'WEB_MEMBER_LOOKUP', diagnosticSink });
  const userId = member.result?.userid || member.result?.userId;
  if (member.errcode !== 0 || !userId) {
    emitDiagnostic(diagnosticSink, 'WEB_MEMBER_LOOKUP', 'PROVIDER_REJECTED', { providerCode: safeProviderCode(member) });
    throw new AuthError('DINGTALK_CORP_FORBIDDEN', 403, '钉钉登录失败');
  }
  return { corpId: token.corpId, userId, unionId: profile.unionId, nick: profile.nick || '' };
}

function createDingtalkIdentityClient({ exchangeInternalCode, exchangeWebCode, request = requestJson, configuration = getDingtalkConfig, diagnosticSink = defaultDiagnosticSink } = {}) {
  const options = { request, diagnosticSink };
  return {
    exchangeInternalCode: exchangeInternalCode || ((code) => exchangeInternalAuthCode(code, configuration(), options)),
    exchangeWebCode: exchangeWebCode || ((code) => exchangeWebAuthCode(code, configuration(), options))
  };
}

module.exports = { createDingtalkIdentityClient, exchangeInternalAuthCode, exchangeWebAuthCode, requestJson, safeDiagnosticRecord };
