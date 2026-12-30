<template>
<main class="login-page" :class="{ 'login-page--preview': preview }">
    <header class="login-page__toolbar"><language-selector /></header>
    <div class="login-page__center">
      <login-card>
        <template v-if="isEmergency">
          <login-method-tabs admin />
          <password-login-form :loading="loading" :locked-seconds="lockRemainingSeconds" :feedback-kind="feedbackKind" :require-captcha="requireCaptcha" :captcha-svg="captchaSvg" :captcha-error="captchaError" :error-message="formError" @submit="submitEmergency" @refresh-captcha="fetchCaptcha" @clear-captcha-error="clearCaptchaError" />
        </template>
        <auth-status-panel v-else-if="optionsError" :title="$t('login.configurationUnavailableTitle')" :message="$t('auth.configurationUnavailable')" :action-label="$t('shared.retry')" :loading="optionsLoading" @retry="loadLoginOptions">
          <template #secondary><router-link to="/admin/login">{{ $t('login.emergencyTitle') }}</router-link></template>
        </auth-status-panel>
        <p v-else-if="optionsLoading" class="login-page__unavailable" aria-live="polite">{{ $t('shared.loading') }}</p>
        <template v-else>
          <login-method-tabs v-if="!isDingTalk" v-model="activeTab" :show-qr="dingtalkEnabled" :show-password="localLoginEnabled" />
          <password-login-form v-if="activeTab === 'local'" :loading="loading" :locked-seconds="lockRemainingSeconds" :feedback-kind="feedbackKind" :require-captcha="requireCaptcha" :captcha-svg="captchaSvg" :captcha-error="captchaError" :error-message="formError" show-remember @submit="handleLoginSubmit" @refresh-captcha="fetchCaptcha" @clear-captcha-error="clearCaptchaError" />
          <dingtalk-qr-login v-else-if="dingtalkEnabled" :qr-data-url="qrDataUrl" :error="qrError" :in-app-error="dingFailed" :in-app-loading="dingLoading" :in-dingtalk="isDingTalk" @refresh="startQrSession" @in-app-login="loginFromDingtalk" />
          <auth-status-panel v-else :title="$t('login.configurationUnavailableTitle')" :message="$t('auth.configurationUnavailable')" :action-label="$t('shared.retry')" @retry="loadLoginOptions" />
        </template>
      </login-card>
    </div>
    <footer v-if="!preview" class="login-page__footer">
      <router-link v-if="isEmergency" to="/login">{{ $t('login.backToNormalLogin') }}</router-link>
      <router-link v-else-if="!optionsError" to="/admin/login">{{ $t('login.emergencyTitle') }}</router-link>
    </footer>
  </main>
</template>

<script setup>
import LanguageSelector from '../components/auth/LanguageSelector.vue'
import LoginCard from '../components/auth/LoginCard.vue'
import LoginMethodTabs from '../components/auth/LoginMethodTabs.vue'
import PasswordLoginForm from '../components/auth/PasswordLoginForm.vue'
import DingtalkQrLogin from '../components/auth/DingtalkQrLogin.vue'
import AuthStatusPanel from '../components/auth/AuthStatusPanel.vue'
import { useLogin } from '../composables/useLogin'

const props = defineProps({
  preview: {
    type: Boolean,
    default: false
  }
})

const {
  activeTab, isEmergency, isDingTalk, localLoginEnabled, dingtalkEnabled, optionsLoading, optionsError,
  loading, dingLoading, dingFailed, lockRemainingSeconds, feedbackKind, requireCaptcha, captchaSvg, captchaError, formError, qrDataUrl, qrError,
  fetchCaptcha, clearCaptchaError, loadLoginOptions, loginFromDingtalk, startQrSession, submitLocal, submitEmergency
} = useLogin({ preview: props.preview })

const handleLoginSubmit = (payload) => {
  if (!props.preview) submitLocal(payload)
}
</script>

<style src="../assets/styles/auth-design-tokens.css"></style>
<style scoped>
.login-page { box-sizing: border-box; display: flex; flex-direction: column; width: 100%; min-height: 100vh; min-height: 100dvh; background: var(--auth-surface-page); color: var(--auth-text-primary); font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
.login-page--preview { min-height: 0; padding: var(--auth-spacing-24); border: 1px solid var(--auth-border-default); border-radius: var(--auth-radius-8); }
.login-page__toolbar { display: flex; flex: none; align-items: center; justify-content: flex-end; padding: var(--auth-spacing-24) var(--auth-spacing-48); }
.login-page__center { display: flex; flex: 1 0 auto; align-items: center; justify-content: center; min-width: 0; padding: var(--auth-spacing-24); }
.login-page__footer { display: flex; flex: none; align-items: center; justify-content: center; padding: var(--auth-spacing-24) 0; }
.login-page__footer a { color: var(--auth-text-secondary); font-size: 12px; line-height: 15px; text-decoration: none; }
.login-page__footer a:hover { color: var(--auth-text-primary); text-decoration: underline; }
.login-page__unavailable { margin: 0; color: var(--auth-text-secondary); font-size: 14px; text-align: center; }
@media (max-width: 480px) { .login-page__toolbar { padding: var(--auth-spacing-16); } .login-page__center { padding: var(--auth-spacing-16); } .login-page__footer { padding: var(--auth-spacing-16) 0; } }
</style>
