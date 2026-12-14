<template>
  <form class="password-form" @submit.prevent="submit">
    <div class="password-form__fields">
      <auth-form-field for-id="login-username" :label="$t('login.username')" :error="fieldErrors.username">
        <template #default="{ invalid, describedby }">
          <auth-input ref="usernameInput" id="login-username" v-model="username" :placeholder="$t('login.validation.usernameRequired')" :invalid="invalid" :describedby="describedby" :disabled="lockedSeconds > 0" autocomplete="username" />
        </template>
      </auth-form-field>
      <auth-form-field for-id="login-password" :label="$t('login.password')" :error="fieldErrors.password">
        <template #default="{ invalid, describedby }">
          <auth-input ref="passwordInput" id="login-password" v-model="password" :type="showPassword ? 'text' : 'password'" :placeholder="$t('login.validation.passwordRequired')" :invalid="invalid" :describedby="describedby" :disabled="lockedSeconds > 0" autocomplete="current-password">
            <template #suffix>
              <button class="password-form__reveal" type="button" :disabled="lockedSeconds > 0" :aria-label="$t('login.togglePasswordVisibility')" @click.prevent="showPassword = !showPassword"><img :src="authIcon('eye-off')" alt="" width="16" height="16" /></button>
            </template>
          </auth-input>
        </template>
      </auth-form-field>
      <auth-form-field v-if="requireCaptcha" for-id="login-captcha" :label="$t('auth.captchaLabel')" :error="captchaFieldError">
        <template #default="{ invalid, describedby }">
          <div class="password-form__captcha-row">
            <auth-input ref="captchaInput" id="login-captcha" v-model="captchaCode" :placeholder="$t('login.captchaPlaceholder')" :invalid="invalid" :describedby="describedby" :disabled="lockedSeconds > 0" autocomplete="off" />
            <div class="password-form__captcha-image" :aria-label="$t('auth.captchaLabel')" v-html="captchaSvg" />
          </div>
        </template>
      </auth-form-field>
      <button v-if="requireCaptcha" class="password-form__refresh" type="button" @click="$emit('refresh-captcha')"><img :src="authIcon('refresh')" alt="" width="12" height="12" />{{ $t('login.refreshCaptcha') }}</button>
    </div>
    <auth-checkbox v-if="showRemember" v-model="rememberMe" :label="$t('login.rememberMe')" :disabled="lockedSeconds > 0" />
    <auth-feedback v-if="errorMessage" class="password-form__feedback" :icon="feedbackKind === 'locked' ? 'lock-keyhole' : ''">
      {{ errorMessage }}
      <template v-if="lockedSeconds > 0" #secondary>{{ $t('auth.lockRemainingSeconds', { seconds: lockedSeconds }) }}</template>
    </auth-feedback>
    <auth-button native-type="submit" :loading="loading" :disabled="lockedSeconds > 0">{{ loading ? $t('login.loggingIn') : $t('login.login') }}</auth-button>
  </form>
</template>

<script setup>
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AuthButton from './AuthButton.vue'
import AuthInput from './AuthInput.vue'
import AuthCheckbox from './AuthCheckbox.vue'
import AuthFeedback from './AuthFeedback.vue'
import AuthFormField from './AuthFormField.vue'
import { authIcon } from './authAssets'
import { passwordLoginPayload } from './passwordLoginPayload.mjs'
import { validatePasswordLogin } from './passwordLoginValidation.mjs'

const props = defineProps({ loading: Boolean, lockedSeconds: { type: Number, default: 0 }, feedbackKind: { type: String, default: '' }, requireCaptcha: Boolean, captchaSvg: { type: String, default: '' }, captchaError: { type: String, default: '' }, errorMessage: { type: String, default: '' }, showRemember: Boolean })
const emit = defineEmits(['submit', 'refresh-captcha', 'clear-captcha-error'])
const { t } = useI18n()
const username = ref('')
const password = ref('')
const captchaCode = ref('')
const rememberMe = ref(false)
const showPassword = ref(false)
const usernameInput = ref(null)
const passwordInput = ref(null)
const captchaInput = ref(null)
const fieldErrors = reactive({ username: '', password: '', captcha: '' })
const captchaFieldError = computed(() => fieldErrors.captcha || props.captchaError)

watch(username, () => { fieldErrors.username = '' })
watch(password, () => { fieldErrors.password = '' })
watch(captchaCode, () => {
  fieldErrors.captcha = ''
  if (props.captchaError) emit('clear-captcha-error')
})

async function submit () {
  const validation = validatePasswordLogin({ username: username.value, password: password.value, captchaCode: captchaCode.value, requireCaptcha: props.requireCaptcha }, {
    usernameRequired: t('login.validation.usernameRequired'),
    passwordRequired: t('login.validation.passwordRequired'),
    captchaRequired: t('auth.captchaRequired')
  })
  Object.assign(fieldErrors, validation.errors)
  if (validation.firstInvalid) {
    await nextTick()
    const inputs = { username: usernameInput, password: passwordInput, captcha: captchaInput }
    inputs[validation.firstInvalid].value?.focus()
    return
  }
  emit('submit', passwordLoginPayload({ username: username.value, password: password.value, captchaCode: captchaCode.value, rememberMe: rememberMe.value, showRemember: props.showRemember }))
}
</script>

<style scoped>
.password-form { display: flex; flex-direction: column; gap: var(--auth-spacing-8); }
.password-form__fields { display: flex; flex-direction: column; gap: var(--auth-spacing-16); }
.password-form__reveal { display: grid; place-items: center; width: 16px; height: 24px; padding: 0; border: 0; background: transparent; cursor: pointer; }
.password-form__reveal img { display: block; }
.password-form__captcha-row { display: grid; grid-template-columns: minmax(0, 1fr) 112px; gap: var(--auth-spacing-12); }
.password-form__captcha-image { display: grid; place-items: center; height: 40px; overflow: hidden; border: 1px solid var(--auth-border-default); border-radius: var(--auth-radius-4); background: var(--auth-surface-subtle); }
.password-form__captcha-image :deep(svg) { width: 100%; height: 100%; }
.password-form__refresh { display: inline-flex; align-items: center; align-self: flex-end; gap: var(--auth-spacing-4); padding: 0; border: 0; background: transparent; color: var(--auth-selection); font: inherit; font-size: 12px; cursor: pointer; }
.password-form__refresh img { display: block; }
.password-form__feedback { margin: var(--auth-spacing-16) 0; }
</style>
