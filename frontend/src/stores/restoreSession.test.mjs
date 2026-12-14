import test from 'node:test'
import assert from 'node:assert/strict'
import { restoreSessionFromCookie } from './restoreSession.mjs'

test('restores the access token and user from a refresh cookie', async () => {
  const state = { token: null, user: null }
  const restored = await restoreSessionFromCookie({
    refresh: async () => ({ data: { token: 'new-access-token' } }),
    loadUser: async () => ({ data: { user: { id: 7 } } }),
    setToken: (token) => { state.token = token },
    setUser: (user) => { state.user = user },
    clear: () => { state.token = null; state.user = null }
  })
  assert.equal(restored, true)
  assert.deepEqual(state, { token: 'new-access-token', user: { id: 7 } })
})

test('missing or rejected refresh cookies leave no authenticated state', async () => {
  for (const refresh of [async () => { throw new Error('Unauthorized') }, async () => ({ data: {} })]) {
    const state = { token: 'stale', user: { id: 7 } }
    const restored = await restoreSessionFromCookie({
      refresh,
      loadUser: async () => ({ data: { user: { id: 7 } } }),
      setToken: (token) => { state.token = token },
      setUser: (user) => { state.user = user },
      clear: () => { state.token = null; state.user = null }
    })
    assert.equal(restored, false)
    assert.deepEqual(state, { token: null, user: null })
  }
})

test('profile failure clears a freshly refreshed access token', async () => {
  const state = { token: null, user: null }
  const restored = await restoreSessionFromCookie({
    refresh: async () => ({ data: { token: 'new-access-token' } }),
    loadUser: async () => { throw new Error('Profile unavailable') },
    setToken: (token) => { state.token = token },
    setUser: (user) => { state.user = user },
    clear: () => { state.token = null; state.user = null }
  })
  assert.equal(restored, false)
  assert.deepEqual(state, { token: null, user: null })
})
