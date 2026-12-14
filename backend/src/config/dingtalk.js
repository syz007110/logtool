function getDingtalkConfig(env = process.env) {
  return Object.freeze({
    corpId: String(env.DINGTALK_CORP_ID || '').trim() || null,
    appKey: String(env.DINGTALK_APP_KEY || '').trim() || null,
    appSecret: String(env.DINGTALK_APP_SECRET || '').trim() || null,
    webClientId: String(env.DINGTALK_WEB_CLIENT_ID || '').trim() || null,
    webClientSecret: String(env.DINGTALK_WEB_CLIENT_SECRET || '').trim() || null,
    webRedirectUri: String(env.DINGTALK_WEB_REDIRECT_URI || '').trim() || null,
    runtimeEnvironment: String(env.NODE_ENV || 'development').trim().toLowerCase(),
    qrSessionTtlSeconds: Number.parseInt(String(env.DINGTALK_QR_SESSION_TTL_SECONDS || '300'), 10) || 300
  });
}

module.exports = { getDingtalkConfig };
