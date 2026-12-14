export function passwordLoginPayload ({ username, password, captchaCode, rememberMe, showRemember }) {
  return { username, password, captchaCode, rememberMe: showRemember === true && rememberMe === true }
}
