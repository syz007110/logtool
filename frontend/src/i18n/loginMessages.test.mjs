import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createI18n } from 'vue-i18n'

for (const locale of ['zh-CN', 'en-US']) {
  test(`${locale} login lock messages interpolate duration values`, () => {
    const messages = JSON.parse(readFileSync(new URL(`./locales/${locale}.json`, import.meta.url), 'utf8'))
    const i18n = createI18n({ legacy: false, locale, messages: { [locale]: messages } })
    const locked = i18n.global.t('auth.loginLocked', { minutes: 15 })
    const remaining = i18n.global.t('auth.lockRemainingSeconds', { seconds: 42 })
    const rememberMe = i18n.global.t('login.rememberMe')
    assert.match(locked, /15/)
    assert.match(remaining, /42/)
    assert.notEqual(rememberMe, 'login.rememberMe')
    assert.ok(rememberMe.length > 0)
    assert.doesNotMatch(`${locked} ${remaining}`, /\{\{?|\}\}?/)
  })
}

test('desktop login message namespaces stay structurally aligned', () => {
  const zh = JSON.parse(readFileSync(new URL('./locales/zh-CN.json', import.meta.url), 'utf8'))
  const en = JSON.parse(readFileSync(new URL('./locales/en-US.json', import.meta.url), 'utf8'))
  const keys = value => Object.keys(value).sort()
  assert.deepEqual(keys(zh.login), keys(en.login))
  assert.deepEqual(keys(zh.login.validation), keys(en.login.validation))
  assert.deepEqual(keys(zh.auth), keys(en.auth))
})
