import test from 'node:test'
import assert from 'node:assert/strict'
import { pageOwnsAuthError } from './authFlowPolicy.mjs'

test('desktop login errors stay with the login page', () => {
  assert.equal(pageOwnsAuthError({ _authFlow: true }), true)
})

test('unmarked requests keep existing global handling', () => {
  assert.equal(pageOwnsAuthError(undefined), false)
  assert.equal(pageOwnsAuthError({ _silentError: true }), false)
})
