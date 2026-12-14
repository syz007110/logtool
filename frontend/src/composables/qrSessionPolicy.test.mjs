import test from 'node:test'
import assert from 'node:assert/strict'
import { qrSessionMode } from './qrSessionPolicy.mjs'

const pendingLogin = { enabled: true, inDingTalk: false, emergency: false, activeTab: 'dingtalk', authenticated: false, visibilityState: 'visible' }

test('QR session is active only on the visible desktop scan tab', () => {
  assert.equal(qrSessionMode(pendingLogin), 'active')
  assert.equal(qrSessionMode({ ...pendingLogin, visibilityState: 'hidden' }), 'deferred')
  assert.equal(qrSessionMode({ ...pendingLogin, activeTab: 'local' }), 'inactive')
  assert.equal(qrSessionMode({ ...pendingLogin, emergency: true }), 'inactive')
  assert.equal(qrSessionMode({ ...pendingLogin, inDingTalk: true }), 'inactive')
  assert.equal(qrSessionMode({ ...pendingLogin, authenticated: true }), 'inactive')
  assert.equal(qrSessionMode({ ...pendingLogin, enabled: false }), 'inactive')
})
