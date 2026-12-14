export function validatePasswordLogin ({ username, password, captchaCode, requireCaptcha }, messages) {
  const errors = {
    username: String(username || '').trim() ? '' : messages.usernameRequired,
    password: password ? '' : messages.passwordRequired,
    captcha: requireCaptcha && !String(captchaCode || '').trim() ? messages.captchaRequired : ''
  }
  return {
    errors,
    firstInvalid: ['username', 'password', 'captcha'].find(field => errors[field]) || ''
  }
}
