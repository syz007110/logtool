import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import * as dd from 'dingtalk-jsapi'
import QRCode from 'qrcode'
import api from '@/api'
import { useAuthStore } from '@/stores/auth'
import { qrSessionMode } from './qrSessionPolicy.mjs'

export function useLogin ({ preview = false } = {}) {
  const { t } = useI18n()
  const route = useRoute()
  const router = useRouter()
  const authStore = useAuthStore()
  const isEmergency = computed(() => route.path === '/admin/login')
  const isDingTalk = preview ? false : navigator.userAgent.toLowerCase().includes('dingtalk')
  const activeTab = ref(preview ? 'local' : 'dingtalk')
  const localLoginEnabled = ref(false)
  const dingtalkEnabled = ref(false)
  const optionsLoading = ref(true)
  const optionsError = ref(false)
  const dingtalkCorpId = ref('')
  const dingtalkClientId = ref('')
  const loading = ref(false)
  const dingLoading = ref(false)
  const dingFailed = ref(false)
  const requireCaptcha = ref(false)
  const lockRemainingSeconds = ref(0)
  const feedbackKind = ref('')
  const captchaId = ref('')
  const captchaSvg = ref('')
  const captchaError = ref('')
  const formError = ref('')
  const qrDataUrl = ref('')
  const qrError = ref(false)
  let qrPollTimer = null
  let qrExpiryTimer = null
  let qrGeneration = 0
  let qrPolling = false
  let qrRefreshWhenVisible = false
  let autoDingAttempted = false
  let lockTimer = null

  function startLockCountdown (seconds) {
    if (lockTimer) clearInterval(lockTimer)
    lockRemainingSeconds.value = Math.max(0, Math.ceil(Number(seconds) || 900))
    lockTimer = setInterval(() => {
      lockRemainingSeconds.value = Math.max(0, lockRemainingSeconds.value - 1)
      if (lockRemainingSeconds.value === 0) {
        clearInterval(lockTimer)
        lockTimer = null
        formError.value = ''
        feedbackKind.value = ''
      }
    }, 1000)
  }

  function finish (response) {
    if (response.data.mustChangePassword) router.replace('/dashboard/account')
    else router.replace('/smart-search')
  }

  async function fetchCaptcha ({ preserveError = false } = {}) {
    if (!preserveError) captchaError.value = ''
    try {
      const { data } = await api.auth.getCaptcha({ _authFlow: true })
      captchaId.value = data.captchaId
      captchaSvg.value = data.svg
      return true
    } catch (_) {
      captchaError.value = t('shared.requestFailed')
      return false
    }
  }

  async function submit (method, fields) {
    if (loading.value || lockRemainingSeconds.value > 0) return
    loading.value = true
    formError.value = ''
    captchaError.value = ''
    feedbackKind.value = ''
    try {
      const payload = { ...fields }
      if (requireCaptcha.value) payload.captchaId = captchaId.value
      finish(await authStore[method](payload, { _authFlow: true }))
    } catch (error) {
      const data = error.response?.data || {}
      if (error.response?.status === 423) {
        feedbackKind.value = 'locked'
        startLockCountdown(data.retryAfter)
        formError.value = t('auth.loginLocked', { minutes: Math.ceil((data.retryAfter ?? 900) / 60) })
      } else if (data.code === 'CAPTCHA_INVALID') {
        captchaError.value = t('auth.captchaInvalid')
      } else if (data.code === 'CAPTCHA_REQUIRED') {
        captchaError.value = t('auth.captchaRequired')
      } else if (error.response?.status === 401) {
        feedbackKind.value = 'credentials'
        formError.value = t('auth.invalidCredentials')
      } else {
        formError.value = t('shared.requestFailed')
      }
      if (data.requireCaptcha) {
        requireCaptcha.value = true
        await fetchCaptcha({ preserveError: Boolean(captchaError.value) })
      }
    } finally {
      loading.value = false
    }
  }

  function stopQrSession () {
    qrGeneration += 1
    if (qrPollTimer) clearInterval(qrPollTimer)
    if (qrExpiryTimer) clearTimeout(qrExpiryTimer)
    qrPollTimer = null
    qrExpiryTimer = null
    qrPolling = false
    qrRefreshWhenVisible = false
  }

  function refreshExpiredQrSession (generation) {
    if (generation !== qrGeneration) return
    stopQrSession()
    qrDataUrl.value = ''
    if (document.visibilityState === 'hidden') {
      qrRefreshWhenVisible = true
    } else {
      startQrSession()
    }
  }

  function onQrVisibilityChange () {
    if (document.visibilityState === 'visible' && qrRefreshWhenVisible) {
      qrRefreshWhenVisible = false
      startQrSession()
    }
  }

  async function startQrSession () {
    const mode = qrSessionMode({ enabled: dingtalkEnabled.value, inDingTalk: isDingTalk, emergency: isEmergency.value, activeTab: activeTab.value, authenticated: authStore.isAuthenticated, visibilityState: document.visibilityState })
    if (mode === 'inactive') return
    if (mode === 'deferred') {
      qrRefreshWhenVisible = true
      return
    }
    stopQrSession()
    const generation = qrGeneration
    qrDataUrl.value = ''
    qrError.value = false
    try {
      const { data } = await api.auth.createDingtalkQrSession()
      if (generation !== qrGeneration) return
      qrDataUrl.value = await QRCode.toDataURL(data.authorizationUrl, { width: 216, margin: 1 })
      if (generation !== qrGeneration) return
      qrExpiryTimer = setTimeout(() => {
        refreshExpiredQrSession(generation)
      }, data.expiresIn * 1000)
      qrPollTimer = setInterval(async () => {
        if (qrPolling || generation !== qrGeneration) return
        qrPolling = true
        try {
          const { data: state } = await api.auth.getDingtalkQrStatus()
          if (generation !== qrGeneration) return
          if (state.status === 'ready') {
            stopQrSession()
            try {
              const response = authStore.applyLoginResult(await api.auth.claimDingtalkQrSession())
              finish(response)
            } catch (_) {
              qrDataUrl.value = ''
              qrError.value = true
            }
          } else if (state.status === 'expired') {
            refreshExpiredQrSession(generation)
          }
        } catch (_) {
          if (generation === qrGeneration) {
            stopQrSession()
            qrDataUrl.value = ''
            qrError.value = true
          }
        } finally {
          qrPolling = false
        }
      }, 2000)
    } catch (_) {
      if (generation === qrGeneration) qrError.value = true
    }
  }

  async function loginFromDingtalk () {
    if (dingLoading.value) return
    dingLoading.value = true
    dingFailed.value = false
    try {
      if (!dd?.runtime?.permission?.requestAuthCode || !dingtalkCorpId.value || !dingtalkClientId.value) throw new Error('DingTalk login unavailable')
      const authCode = await new Promise((resolve, reject) => dd.runtime.permission.requestAuthCode({
        corpId: dingtalkCorpId.value,
        clientId: dingtalkClientId.value,
        onSuccess: ({ code }) => resolve(code),
        onFail: reject
      }))
      finish(await authStore.dingtalkLogin({ authCode, rememberMe: true }, { _authFlow: true }))
    } catch (_) {
      dingFailed.value = true
    } finally {
      dingLoading.value = false
    }
  }

  function startDingtalkLogin () {
    if (!dingtalkEnabled.value || isEmergency.value || activeTab.value !== 'dingtalk') return
    if (isDingTalk) {
      if (!autoDingAttempted && !authStore.isAuthenticated) {
        autoDingAttempted = true
        loginFromDingtalk()
      }
    } else {
      startQrSession()
    }
  }

  async function loadLoginOptions () {
    if (preview) {
      localLoginEnabled.value = true
      dingtalkEnabled.value = false
      optionsLoading.value = false
      return
    }
    if (optionsLoading.value && !optionsError.value) return
    optionsLoading.value = true
    optionsError.value = false
    try {
      const { data } = await api.auth.loginOptions({ _authFlow: true })
      localLoginEnabled.value = Boolean(data.localLoginEnabled)
      dingtalkEnabled.value = Boolean(data.dingtalkEnabled)
      dingtalkCorpId.value = data.dingtalkCorpId || ''
      dingtalkClientId.value = data.dingtalkClientId || ''
      if (!dingtalkEnabled.value && localLoginEnabled.value) activeTab.value = 'local'
      startDingtalkLogin()
    } catch (_) {
      optionsError.value = true
    } finally {
      optionsLoading.value = false
    }
  }

  onMounted(async () => {
    document.addEventListener('visibilitychange', onQrVisibilityChange)
    optionsLoading.value = false
    await loadLoginOptions()
  })
  onUnmounted(() => {
    document.removeEventListener('visibilitychange', onQrVisibilityChange)
    stopQrSession()
    if (lockTimer) clearInterval(lockTimer)
  })
  watch([activeTab, isEmergency], () => {
    if (isEmergency.value || activeTab.value !== 'dingtalk') {
      stopQrSession()
    } else {
      startDingtalkLogin()
    }
  })

  return {
    activeTab,
    isEmergency,
    isDingTalk,
    localLoginEnabled,
    dingtalkEnabled,
    optionsLoading,
    optionsError,
    loading,
    dingLoading,
    dingFailed,
    requireCaptcha,
    lockRemainingSeconds,
    feedbackKind,
    captchaSvg,
    captchaError,
    formError,
    qrDataUrl,
    qrError,
    fetchCaptcha,
    clearCaptchaError: () => { captchaError.value = '' },
    loadLoginOptions,
    loginFromDingtalk,
    startQrSession,
    submitLocal: (fields) => submit('login', fields),
    submitEmergency: (fields) => submit('emergencyLogin', fields)
  }
}
