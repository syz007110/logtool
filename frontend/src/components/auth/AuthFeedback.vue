<template>
  <div class="auth-feedback" role="alert" aria-live="polite">
    <img v-if="icon" :src="authIcon(icon)" alt="" width="16" height="16" />
    <div class="auth-feedback__content">
      <slot />
      <div v-if="$slots.secondary" class="auth-feedback__secondary"><slot name="secondary" /></div>
    </div>
  </div>
</template>

<script setup>
import { authIcon } from './authAssets'

defineProps({ icon: { type: String, default: '' } })
</script>

<style scoped>
.auth-feedback { box-sizing: border-box; display: flex; align-items: flex-start; gap: var(--auth-spacing-8); width: 100%; min-height: 39px; padding: var(--auth-spacing-12); border-radius: var(--auth-radius-4); background: var(--auth-status-error-background); color: var(--auth-status-error-text); font-size: 12px; line-height: 15px; }
.auth-feedback > img { display: block; flex: none; width: 16px; height: 16px; }
.auth-feedback__content { min-width: 0; }
.auth-feedback__secondary { margin-top: var(--auth-spacing-4); color: var(--auth-text-secondary); }
</style>
