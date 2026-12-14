const crypto = require('crypto');
const { cacheManager } = require('../config/cache');
const { getDingtalkConfig } = require('../config/dingtalk');
const { createDingtalkIdentityClient } = require('./dingtalkIdentityClient');
const { AuthError } = require('./authErrors');

const PREFIX = 'auth:dingtalk:qr:';
const validState = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const digest = (value) => crypto.createHash('sha256').update(value).digest('hex');
const random = () => crypto.randomBytes(32).toString('hex');

function createDingtalkQrSessionService({ cache = cacheManager, configuration = getDingtalkConfig, identityClient = createDingtalkIdentityClient() } = {}) {
  function validRedirectUri(value, environment) {
    try {
      const url = new URL(value);
      return (url.protocol === 'https:' || (environment !== 'production' && url.protocol === 'http:')) &&
        Boolean(url.hostname) && !url.username && !url.password && !url.hash;
    } catch (_) {
      return false;
    }
  }
  function client() {
    if (!cache.isConnected || !cache.client) throw new AuthError('AUTH_CONFIGURATION_INVALID', 503, '扫码登录暂不可用');
    return cache.client;
  }
  function config() {
    const value = configuration();
    if (!value.corpId || !value.webClientId || !value.webClientSecret || !value.webRedirectUri || !value.appKey || !value.appSecret || !validRedirectUri(value.webRedirectUri, value.runtimeEnvironment || 'production')) {
      throw new AuthError('AUTH_CONFIGURATION_INVALID', 503, '扫码登录未配置');
    }
    return value;
  }
  function parseTicket(ticket) {
    const [state, secret] = String(ticket || '').split('.');
    if (!validState(state) || !validState(secret)) throw new AuthError('DINGTALK_AUTH_FAILED', 400, '扫码会话无效');
    return { state, secret };
  }
  async function create(rememberMe = false) {
    const settings = config();
    const state = random();
    const secret = random();
    const expiresIn = Math.min(Math.max(settings.qrSessionTtlSeconds, 60), 600);
    const session = { ticketHash: digest(secret), rememberMe: !!rememberMe, status: 'pending' };
    const stored = await client().set(PREFIX + state, JSON.stringify(session), { EX: expiresIn, NX: true });
    if (stored !== 'OK') throw new AuthError('AUTH_CONFIGURATION_INVALID', 503, '扫码会话创建失败');
    const authorizationUrl = new URL('https://login.dingtalk.com/oauth2/auth');
    authorizationUrl.searchParams.set('client_id', settings.webClientId);
    authorizationUrl.searchParams.set('redirect_uri', settings.webRedirectUri);
    authorizationUrl.searchParams.set('state', state);
    authorizationUrl.searchParams.set('response_type', 'code');
    authorizationUrl.searchParams.set('prompt', 'consent');
    authorizationUrl.searchParams.set('scope', 'openid corpid');
    return { authorizationUrl: authorizationUrl.toString(), expiresIn, ticket: `${state}.${secret}` };
  }
  async function status(ticket) {
    const { state, secret } = parseTicket(ticket);
    const value = await client().get(PREFIX + state);
    if (!value) return { status: 'expired' };
    const session = JSON.parse(value);
    if (session.ticketHash !== digest(secret)) throw new AuthError('DINGTALK_AUTH_FAILED', 400, '扫码会话无效');
    return { status: session.status };
  }
  async function callback(state, code) {
    if (!validState(state) || !code || String(code).length > 4096) throw new AuthError('DINGTALK_AUTH_FAILED', 400, '扫码回调无效');
    config();
    const redis = client();
    const key = PREFIX + state;
    const reserved = await redis.eval("local raw=redis.call('GET',KEYS[1]); if not raw then return 0 end; local s=cjson.decode(raw); if s.status~='pending' then return 0 end; s.status='processing'; redis.call('SET',KEYS[1],cjson.encode(s),'KEEPTTL'); return 1", { keys: [key] });
    if (reserved !== 1) throw new AuthError('DINGTALK_AUTH_FAILED', 400, '扫码会话无效');
    try {
      const identity = await identityClient.exchangeWebCode(code);
      const result = await redis.eval("local raw=redis.call('GET',KEYS[1]); if not raw then return 0 end; local s=cjson.decode(raw); if s.status~='processing' then return 0 end; s.status='ready'; s.identity=cjson.decode(ARGV[1]); redis.call('SET',KEYS[1],cjson.encode(s),'KEEPTTL'); return 1", { keys: [key], arguments: [JSON.stringify(identity)] });
      if (result !== 1) throw new AuthError('DINGTALK_AUTH_FAILED', 400, '扫码会话已过期');
    } catch (error) {
      await redis.del(key);
      throw error;
    }
  }
  async function claim(ticket) {
    const { state, secret } = parseTicket(ticket);
    const result = await client().eval("local raw=redis.call('GET',KEYS[1]); if not raw then return nil end; local s=cjson.decode(raw); if s.ticketHash~=ARGV[1] or s.status~='ready' then return nil end; redis.call('DEL',KEYS[1]); return raw", { keys: [PREFIX + state], arguments: [digest(secret)] });
    if (!result) throw new AuthError('DINGTALK_AUTH_FAILED', 400, '扫码尚未完成或已过期');
    const session = JSON.parse(result);
    return { identity: session.identity, rememberMe: session.rememberMe };
  }
  return { create, callback, status, claim };
}

module.exports = { createDingtalkQrSessionService, dingtalkQrSessionService: createDingtalkQrSessionService() };
