import test from 'node:test'
import assert from 'node:assert/strict'
import { passwordLoginPayload } from './passwordLoginPayload.mjs'

test('ordinary password login sends the checkbox choice', () => {
  const fields = { username: 'alice', password: 'secret', captchaCode: '', showRemember: true }
  assert.equal(passwordLoginPayload({ ...fields, rememberMe: false }).rememberMe, false)
  assert.equal(passwordLoginPayload({ ...fields, rememberMe: true }).rememberMe, true)
})

test('emergency entry cannot request a remembered session', () => {
  assert.equal(passwordLoginPayload({ username: 'admin', password: 'secret', captchaCode: '', showRemember: false, rememberMe: true }).rememberMe, false)
})
