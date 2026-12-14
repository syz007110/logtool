<template>
  <div class="auth-field" :class="{ 'auth-field--invalid': Boolean(error) }">
    <label :for="forId">{{ label }}</label>
    <slot :invalid="Boolean(error)" :describedby="error ? errorId : undefined" />
    <p v-if="error" :id="errorId" class="auth-field__error" role="alert">{{ error }}</p>
  </div>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  forId: { type: String, required: true },
  label: { type: String, required: true },
  error: { type: String, default: '' }
})
const errorId = computed(() => `${props.forId}-error`)
</script>

<style scoped>
.auth-field { display: flex; flex-direction: column; gap: var(--auth-spacing-8); color: var(--auth-text-primary); font-size: 14px; line-height: 17px; }
.auth-field__error { min-height: 15px; margin: calc(-1 * var(--auth-spacing-4)) 0 0; color: var(--auth-status-error-text); font-size: 12px; line-height: 15px; }
</style>
