import test from 'node:test'
import assert from 'node:assert/strict'
import { validatePasswordLogin } from './passwordLoginValidation.mjs'

const messages = { usernameRequired: 'username', passwordRequired: 'password', captchaRequired: 'captcha' }

test('required validation reports fields in visual order', () => {
  const result = validatePasswordLogin({ username: ' ', password: '', captchaCode: '', requireCaptcha: true }, messages)
  assert.deepEqual(result.errors, { username: 'username', password: 'password', captcha: 'captcha' })
  assert.equal(result.firstInvalid, 'username')
})

test('captcha is required only after the server enables it', () => {
  const fields = { username: 'operator', password: 'secret', captchaCode: '', requireCaptcha: false }
  assert.equal(validatePasswordLogin(fields, messages).errors.captcha, '')
  assert.equal(validatePasswordLogin({ ...fields, requireCaptcha: true }, messages).firstInvalid, 'captcha')
})

test('valid fields do not produce errors', () => {
  const result = validatePasswordLogin({ username: 'operator', password: 'secret', captchaCode: 'K7M2', requireCaptcha: true }, messages)
  assert.deepEqual(result.errors, { username: '', password: '', captcha: '' })
  assert.equal(result.firstInvalid, '')
})
