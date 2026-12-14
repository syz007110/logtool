<template>
  <div class="qr-login">
    <template v-if="inDingtalk">
      <h1 class="qr-login__title">{{ $t('login.dingtalkLogin') }}</h1>
      <template v-if="inAppError">
        <auth-feedback>{{ $t('auth.dingtalkLoginFailed') }}</auth-feedback>
        <auth-button :loading="inAppLoading" @click="$emit('in-app-login')">{{ $t('shared.retry') }}</auth-button>
      </template>
      <p v-else class="qr-login__in-app-hint" aria-live="polite">{{ $t('login.dingtalkIdentityLoading') }}</p>
    </template>
    <template v-else>
      <div class="qr-login__frame" :class="{ 'qr-login__frame--empty': !qrDataUrl }" aria-live="polite">
        <img v-if="qrDataUrl" class="qr-login__qr" :src="qrDataUrl" :alt="$t('login.dingtalkScan')" />
        <template v-else>
          <img :src="authIcon('scan-line')" alt="" width="48" height="48" />
          <span>{{ error ? $t('login.qrUnavailable') : $t('login.scanLoading') }}</span>
        </template>
      </div>
      <template v-if="error">
        <auth-feedback>{{ $t('login.scanError') }}</auth-feedback>
        <auth-button @click="$emit('refresh')">{{ $t('login.refreshQrCode') }}</auth-button>
      </template>
      <p v-else class="qr-login__instruction">{{ $t('login.scanInstruction') }}</p>
    </template>
  </div>
</template>

<script setup>
import AuthButton from './AuthButton.vue'
import AuthFeedback from './AuthFeedback.vue'
import { authIcon } from './authAssets'

defineProps({ qrDataUrl: { type: String, default: '' }, error: Boolean, inAppError: Boolean, inAppLoading: Boolean, inDingtalk: Boolean })
defineEmits(['refresh', 'in-app-login'])
</script>

<style scoped>
.qr-login { display: flex; flex-direction: column; align-items: center; gap: var(--auth-spacing-24); }
.qr-login__title { align-self: stretch; margin: 0; color: var(--auth-text-primary); font-size: 20px; font-weight: 600; line-height: 24px; }
.qr-login__frame { box-sizing: border-box; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--auth-spacing-16); width: 216px; height: 216px; border: 1px solid var(--auth-border-default); border-radius: var(--auth-radius-4); background: var(--auth-surface-card); color: var(--auth-text-secondary); font-size: 14px; }
.qr-login__frame--empty { background: var(--auth-surface-subtle); }
.qr-login__frame > img:not(.qr-login__qr) { display: block; width: 48px; height: 48px; }
.qr-login__qr { display: block; width: 100%; height: 100%; object-fit: contain; }
.qr-login__instruction { margin: 0; color: var(--auth-text-primary); font-size: 14px; line-height: 17px; text-align: center; }
.qr-login__in-app-hint { margin: 0; color: var(--auth-text-secondary); font-size: 14px; text-align: center; }
</style>
