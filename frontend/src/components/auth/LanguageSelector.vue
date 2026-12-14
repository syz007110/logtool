<template>
  <div class="language-selector">
    <button class="language-selector__trigger" type="button" :aria-label="$t('login.chooseLanguage')" :aria-expanded="open" aria-haspopup="menu" @click="open = !open" @keydown.esc="open = false">
      <img :src="authIcon('language')" alt="" width="16" height="16" />
      <span>{{ currentLabel }}</span>
      <img :src="authIcon(open ? 'chevron-up' : 'chevron-down')" alt="" width="14" height="14" />
    </button>
    <div v-if="open" class="language-selector__menu" role="menu">
      <button v-for="option in options" :key="option.code" class="language-selector__option" :class="{ 'is-selected': option.code === locale }" type="button" role="menuitemradio" :aria-checked="option.code === locale" @click="select(option.code)">
        {{ $t(option.label) }}
        <img v-if="option.code === locale" :src="authIcon('check')" alt="" width="14" height="14" />
      </button>
    </div>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { loadLocaleMessages } from '../../i18n'
import { authIcon } from './authAssets'

const { locale, t } = useI18n()
const open = ref(false)
const options = [
  { code: 'zh-CN', label: 'login.languageSimplifiedChinese' },
  { code: 'en-US', label: 'login.languageEnglish' }
]
const currentLabel = computed(() => t(options.find(item => item.code === locale.value)?.label || options[0].label))
async function select (code) {
  await loadLocaleMessages(code)
  open.value = false
}
</script>

<style scoped>
.language-selector { position: relative; width: 160px; }
.language-selector__trigger { display: flex; align-items: center; justify-content: flex-end; gap: var(--auth-spacing-8); width: 100%; height: 32px; padding: 0; border: 0; background: transparent; color: var(--auth-text-secondary); font: inherit; font-size: 14px; cursor: pointer; }
.language-selector__trigger img { display: block; flex: none; }
.language-selector__menu { position: absolute; top: 40px; right: 0; z-index: 5; box-sizing: border-box; width: 160px; padding: var(--auth-spacing-4); border: 1px solid var(--auth-border-subtle); border-radius: var(--auth-radius-8); background: var(--auth-surface-card); box-shadow: var(--auth-menu-shadow); }
.language-selector__option { display: flex; align-items: center; justify-content: space-between; width: 100%; height: 36px; padding: 0 var(--auth-spacing-12); border: 0; border-radius: var(--auth-radius-4); background: transparent; color: var(--auth-text-primary); font: inherit; font-size: 14px; text-align: left; cursor: pointer; }
.language-selector__option.is-selected { background: var(--auth-selection-background); color: var(--auth-selection); }
.language-selector__option:hover { background: var(--auth-surface-subtle); }
.language-selector__option img { display: block; }
</style>
