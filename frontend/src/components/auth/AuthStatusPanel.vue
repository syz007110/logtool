<template>
  <div class="auth-status-panel">
    <h1 class="auth-status-panel__title">{{ title }}</h1>
    <auth-feedback :icon="icon">{{ message }}</auth-feedback>
    <auth-button :loading="loading" @click="$emit('retry')">{{ actionLabel }}</auth-button>
    <slot name="secondary" />
  </div>
</template>

<script setup>
import AuthButton from './AuthButton.vue'
import AuthFeedback from './AuthFeedback.vue'

defineProps({
  title: { type: String, required: true },
  message: { type: String, required: true },
  actionLabel: { type: String, required: true },
  icon: { type: String, default: '' },
  loading: Boolean
})
defineEmits(['retry'])
</script>

<style scoped>
.auth-status-panel { display: flex; flex-direction: column; gap: var(--auth-spacing-16); width: 100%; }
.auth-status-panel__title { margin: 0 0 var(--auth-spacing-4); color: var(--auth-text-primary); font-size: 20px; font-weight: 600; line-height: 24px; }
.auth-status-panel :deep(a) { color: var(--auth-text-secondary); font-size: 12px; line-height: 15px; text-align: center; text-decoration: none; }
.auth-status-panel :deep(a:hover) { color: var(--auth-text-primary); text-decoration: underline; }
</style>
