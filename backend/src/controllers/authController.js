const crypto = require('crypto');
const { fromHttpRequest } = require('../audit/httpAuditContext');
const { authenticationService } = require('../services/authenticationService');
const { createCaptcha } = require('../services/captchaService');
const { AuthError } = require('../services/authErrors');
const { getAuthConfig } = require('../config/auth');
const { dingtalkQrSessionService } = require('../services/dingtalkQrSessionService');

const authConfig = getAuthConfig();
const REFRESH_COOKIE_NAME = authConfig.refreshCookieName;
const CSRF_COOKIE_NAME = authConfig.csrfCookieName;

function cookieOptions(maxAge) { return { httpOnly: true, secure: authConfig.cookieSecure, sameSite: authConfig.cookieSameSite, path: '/api/auth', maxAge }; }
function csrfCookieOptions(maxAge) { return { httpOnly: false, secure: authConfig.cookieSecure, sameSite: authConfig.cookieSameSite, path: '/', maxAge }; }
function parseCookies(req) { return Object.fromEntries(String(req.headers?.cookie || '').split(';').map((v) => v.trim()).filter(Boolean).map((v) => { const i = v.indexOf('='); return i < 0 ? [] : [v.slice(0, i), decodeURIComponent(v.slice(i + 1))]; }).filter((pair) => pair.length)); }
function refreshToken(req) { return String(req.cookies?.[REFRESH_COOKIE_NAME] || parseCookies(req)[REFRESH_COOKIE_NAME] || '').trim(); }
function csrfValid(req) { const cookies = parseCookies(req); return Boolean(req.headers?.['x-csrf-token']) && String(req.headers['x-csrf-token']) === String(req.cookies?.[CSRF_COOKIE_NAME] || cookies[CSRF_COOKIE_NAME] || ''); }
function clearCookies(res) { res.clearCookie(REFRESH_COOKIE_NAME, cookieOptions(0)); res.clearCookie(CSRF_COOKIE_NAME, csrfCookieOptions(0)); }
function issueCookies(res, result) { res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, cookieOptions(result.refreshTokenMaxAgeMs)); res.cookie(CSRF_COOKIE_NAME, crypto.randomBytes(24).toString('base64url'), csrfCookieOptions(result.refreshTokenMaxAgeMs)); }
function command(req) { return { ...(req.body || {}), ip: req.ip, deviceInfo: String(req.get('user-agent') || '').slice(0, 255) || null }; }
function requireString(value, name, max = 4096) { if (typeof value !== 'string' || !value.trim() || value.length > max) throw new AuthError('INVALID_REQUEST', 400, `${name} 无效`); }
function sendError(res, error, { local = false } = {}) {
  if (!(error instanceof AuthError)) return res.status(500).json({ code: 'INTERNAL_ERROR', message: '操作失败' });
  const masked = local && ['ACCOUNT_INACTIVE', 'LOCAL_LOGIN_NOT_ALLOWED', 'EMERGENCY_LOGIN_FORBIDDEN'].includes(error.code);
  const response = { code: masked ? 'INVALID_CREDENTIALS' : error.code, message: masked ? '用户名或密码错误' : error.message };
  if (['CAPTCHA_REQUIRED', 'CAPTCHA_INVALID'].includes(error.code)) response.requireCaptcha = true;
  if (error.retryAfter) { response.retryAfter = error.retryAfter; res.set('Retry-After', String(error.retryAfter)); }
  return res.status(masked ? 401 : error.status).json(response);
}

async function loginLocal(req, res) { try { requireString(req.body?.username, 'username', 100); requireString(req.body?.password, 'password', 256); const result = await authenticationService.loginLocal(command(req), fromHttpRequest(req)); issueCookies(res, result); res.json({ token: result.token, user: result.user, mustChangePassword: result.mustChangePassword }); } catch (error) { sendError(res, error, { local: true }); } }
async function loginEmergency(req, res) { try { requireString(req.body?.username, 'username', 100); requireString(req.body?.password, 'password', 256); const result = await authenticationService.loginEmergency(command(req), fromHttpRequest(req)); issueCookies(res, result); res.json({ token: result.token, user: result.user, mustChangePassword: result.mustChangePassword }); } catch (error) { sendError(res, error, { local: true }); } }
async function loginDingtalk(req, res) { try { requireString(req.body?.authCode, 'authCode'); const result = await authenticationService.loginDingtalk(command(req), fromHttpRequest(req)); issueCookies(res, result); res.json({ token: result.token, user: result.user, mustChangePassword: result.mustChangePassword }); } catch (error) { sendError(res, error); } }
const QR_COOKIE_NAME = 'dingtalk_qr_session';
const QR_COMPLETE_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>电脑端将自动登录</title>
  <style>
    body { min-height: 100dvh; margin: 0; display: grid; place-items: center; background: #fff; color: #101828; font: 16px/1.6 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    main { box-sizing: border-box; width: min(100%, 420px); padding: 32px 24px; text-align: center; }
    h1 { margin: 0; font-size: 20px; font-weight: 600; }
  </style>
</head>
<body><main><h1>电脑端将自动登录</h1></main></body>
</html>`;
function qrCookieOptions(maxAge) { return { httpOnly: true, secure: authConfig.cookieSecure, sameSite: 'lax', path: '/api/auth/dingtalk/qr', maxAge }; }
function qrTicket(req) { return String(req.cookies?.[QR_COOKIE_NAME] || parseCookies(req)[QR_COOKIE_NAME] || ''); }
async function createDingtalkQrSession(req, res) {
  try {
    const result = await dingtalkQrSessionService.create(req.body?.rememberMe === true);
    res.cookie(QR_COOKIE_NAME, result.ticket, qrCookieOptions(result.expiresIn * 1000));
    res.set('Cache-Control', 'no-store');
    res.json({ authorizationUrl: result.authorizationUrl, expiresIn: result.expiresIn });
  } catch (error) { sendError(res, error); }
}
async function dingtalkQrCallback(req, res) {
  try {
    await dingtalkQrSessionService.callback(req.query?.state, req.query?.authCode || req.query?.code);
    res.set('Cache-Control', 'no-store');
    res.set('Referrer-Policy', 'no-referrer');
    res.redirect(303, '/api/auth/dingtalk/qr/complete');
  } catch (error) {
    try { await authenticationService.recordDingtalkDenied(fromHttpRequest(req), error); } catch (auditError) { return sendError(res, auditError); }
    sendError(res, error);
  }
}
function dingtalkQrComplete(req, res) {
  res.set('Cache-Control', 'no-store');
  res.set('Referrer-Policy', 'no-referrer');
  res.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
  res.status(200).type('html').send(QR_COMPLETE_HTML);
}
async function dingtalkQrStatus(req, res) { try { res.set('Cache-Control', 'no-store'); res.json(await dingtalkQrSessionService.status(qrTicket(req))); } catch (error) { sendError(res, error); } }
async function dingtalkQrClaim(req, res) {
  try {
    const { identity, rememberMe } = await dingtalkQrSessionService.claim(qrTicket(req));
    res.clearCookie(QR_COOKIE_NAME, qrCookieOptions(0));
    const result = await authenticationService.completeDingtalkLogin(identity, { ...command(req), rememberMe }, fromHttpRequest(req));
    issueCookies(res, result);
    res.set('Cache-Control', 'no-store');
    res.json({ token: result.token, user: result.user, mustChangePassword: result.mustChangePassword });
  } catch (error) { sendError(res, error); }
}
async function getCaptcha(req, res) { try { res.json(await createCaptcha()); } catch (error) { sendError(res, error); } }
async function getLoginOptions(req, res) { res.json(authenticationService.getLoginOptions()); }
async function refresh(req, res) { try { if (!csrfValid(req)) throw new AuthError('FORBIDDEN', 403, '请求校验失败'); const result = await authenticationService.refresh(refreshToken(req), command(req), fromHttpRequest(req)); issueCookies(res, result); res.json({ token: result.token }); } catch (error) { clearCookies(res); sendError(res, error); } }
async function logout(req, res) { try { if (!csrfValid(req)) throw new AuthError('FORBIDDEN', 403, '请求校验失败'); await authenticationService.logout(refreshToken(req), fromHttpRequest(req)); clearCookies(res); res.status(204).end(); } catch (error) { clearCookies(res); sendError(res, error); } }
async function completeInitialPassword(req, res) { try { requireString(req.body?.password, 'password', 256); const result = await authenticationService.completeInitialPassword(req.user?.id, req.body.password, { ...command(req), rawRefreshToken: refreshToken(req) }, fromHttpRequest(req)); issueCookies(res, result); res.json({ token: result.token }); } catch (error) { sendError(res, error); } }
async function me(req, res) { try { res.json({ user: await authenticationService.getAuthenticatedUser(req.user?.id) }); } catch (error) { sendError(res, error); } }
module.exports = { loginLocal, loginEmergency, loginDingtalk, createDingtalkQrSession, dingtalkQrCallback, dingtalkQrComplete, dingtalkQrStatus, dingtalkQrClaim, me, getCaptcha, getLoginOptions, refresh, logout, completeInitialPassword };
