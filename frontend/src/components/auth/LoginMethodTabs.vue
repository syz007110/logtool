<template>
  <div class="login-methods" role="tablist" :aria-label="$t('login.title')">
    <button v-if="showQr" class="login-methods__tab" :class="{ 'is-active': modelValue === 'dingtalk' }" type="button" role="tab" :aria-selected="modelValue === 'dingtalk'" @click="$emit('update:modelValue', 'dingtalk')">{{ $t('login.dingtalkScan') }}</button>
    <button v-if="showPassword" class="login-methods__tab" :class="{ 'is-active': modelValue === 'local' }" type="button" role="tab" :aria-selected="modelValue === 'local'" @click="$emit('update:modelValue', 'local')">{{ $t('login.tabPassword') }}</button>
    <div v-if="admin" class="login-methods__tab is-active login-methods__tab--static">{{ $t('login.emergencyTitle') }}</div>
  </div>
</template>

<script setup>
defineProps({ modelValue: { type: String, default: 'dingtalk' }, showQr: Boolean, showPassword: Boolean, admin: Boolean })
defineEmits(['update:modelValue'])
</script>

<style scoped>
.login-methods { display: flex; width: 100%; height: 44px; margin-bottom: var(--auth-spacing-24); border-bottom: 1px solid var(--auth-border-subtle); }
.login-methods__tab { flex: 1; min-width: 0; height: 44px; padding: 0; border: 0; border-bottom: 1px solid var(--auth-border-subtle); background: transparent; color: var(--auth-text-primary); font: inherit; font-size: 14px; white-space: nowrap; cursor: pointer; }
.login-methods__tab.is-active { border-bottom: 2px solid var(--auth-action-primary); }
.login-methods__tab--static { display: flex; align-items: center; justify-content: center; cursor: default; }
.login-methods__tab:focus-visible { outline: 2px solid var(--auth-selection); outline-offset: -2px; }
</style>
