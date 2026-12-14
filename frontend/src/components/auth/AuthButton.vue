<template>
  <button class="auth-button" :class="{ 'auth-button--text': text }" :type="nativeType" :disabled="disabled || loading" v-bind="$attrs">
    <slot />
  </button>
</template>

<script setup>
defineProps({
  nativeType: { type: String, default: 'button' },
  disabled: Boolean,
  loading: Boolean,
  text: Boolean
})
</script>

<style scoped>
.auth-button { display: inline-flex; align-items: center; justify-content: center; width: 100%; height: var(--auth-control-height); border: 0; border-radius: var(--auth-radius-4); background: var(--auth-action-primary); color: var(--auth-action-text); font: inherit; font-size: 14px; font-weight: 400; cursor: pointer; }
.auth-button:hover:not(:disabled) { background: var(--auth-action-hover); }
.auth-button:disabled { background: var(--auth-surface-subtle); color: var(--auth-text-muted); cursor: not-allowed; }
.auth-button--text { width: auto; height: auto; background: transparent; color: var(--auth-text-secondary); }
.auth-button--text:hover:not(:disabled) { background: transparent; color: var(--auth-text-primary); }
.auth-button:focus-visible { outline: 2px solid var(--auth-selection); outline-offset: 2px; }
</style>
