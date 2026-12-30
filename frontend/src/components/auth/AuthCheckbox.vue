<template>
  <label class="auth-checkbox" :class="{ 'is-disabled': disabled }">
    <input
      class="auth-checkbox__input"
      type="checkbox"
      :checked="modelValue"
      :disabled="disabled"
      @change="$emit('update:modelValue', $event.target.checked)"
    >
    <span class="auth-checkbox__label">{{ label }}</span>
  </label>
</template>

<script setup>
defineProps({ modelValue: Boolean, disabled: Boolean, label: { type: String, required: true } })
defineEmits(['update:modelValue'])
</script>

<style scoped>
.auth-checkbox { box-sizing: border-box; display: flex; align-items: center; gap: var(--auth-spacing-8); width: 190px; max-width: 100%; height: 40px; padding: 0 var(--auth-spacing-8); border-radius: var(--auth-radius-8); color: var(--auth-text-primary); cursor: pointer; }
.auth-checkbox__input { box-sizing: border-box; appearance: none; position: relative; flex: none; width: 18px; height: 18px; margin: 0; border: 1px solid var(--auth-border-default); border-radius: var(--auth-radius-4); background: var(--auth-surface-card); cursor: inherit; }
.auth-checkbox__input:checked { border-color: var(--auth-selection); background: var(--auth-selection); }
.auth-checkbox__input:checked::after { content: ''; position: absolute; top: 2px; left: 5px; width: 5px; height: 9px; border: solid var(--auth-control-check); border-width: 0 2px 2px 0; transform: rotate(45deg); }
.auth-checkbox__input:focus-visible { outline: 2px solid var(--auth-selection); outline-offset: 2px; }
.auth-checkbox.is-disabled { opacity: .5; cursor: not-allowed; }
.auth-checkbox__label { font-size: 14px; font-weight: 500; line-height: 17px; white-space: nowrap; }
</style>
