<template>
  <span class="auth-input" :class="{ 'auth-input--invalid': invalid, 'auth-input--disabled': disabled }">
    <input ref="input" :id="id" :value="modelValue" :type="type" :placeholder="placeholder" :autocomplete="autocomplete" :disabled="disabled" :aria-invalid="invalid || undefined" :aria-describedby="describedby || undefined" v-bind="$attrs" @input="$emit('update:modelValue', $event.target.value)" />
    <slot name="suffix" />
  </span>
</template>

<script setup>
import { ref } from 'vue'

defineOptions({ inheritAttrs: false })
defineProps({
  id: { type: String, required: true },
  modelValue: { type: String, default: '' },
  type: { type: String, default: 'text' },
  placeholder: { type: String, default: '' },
  autocomplete: { type: String, default: 'off' },
  describedby: { type: String, default: '' },
  disabled: Boolean,
  invalid: Boolean
})
defineEmits(['update:modelValue'])
const input = ref(null)
defineExpose({ focus: () => input.value?.focus() })
</script>

<style scoped>
.auth-input { box-sizing: border-box; display: flex; align-items: center; width: 100%; height: var(--auth-control-height); padding: 0 var(--auth-spacing-12); border: 1px solid var(--auth-border-default); border-radius: var(--auth-radius-4); background: var(--auth-surface-card); }
.auth-input:focus-within { border-color: var(--auth-selection); box-shadow: 0 0 0 2px rgba(20, 71, 230, .08); }
.auth-input--invalid { border-color: var(--auth-border-danger); }
.auth-input--disabled { background: var(--auth-surface-subtle); }
input:disabled { cursor: not-allowed; }
input { box-sizing: border-box; flex: 1; min-width: 0; height: 100%; padding: 0; border: 0; outline: 0; background: transparent; color: var(--auth-text-primary); font: inherit; font-size: 14px; }
input::placeholder { color: var(--auth-text-placeholder); }
</style>
