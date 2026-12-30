<template>
  <section class="login-card" :aria-label="$t('login.title')">
    <div class="login-card__highlight login-card__highlight--top" aria-hidden="true" />
    <div class="login-card__highlight login-card__highlight--side" aria-hidden="true" />
    <div class="login-card__brand"><img :src="authIcon('logo')" alt="LogTool" width="136" height="40" /></div>
    <slot />
  </section>
</template>

<script setup>
import { authIcon } from './authAssets'
</script>

<style scoped>
.login-card { box-sizing: border-box; position: relative; isolation: isolate; width: 424px; max-width: 100%; padding: var(--auth-spacing-32); overflow: hidden; border: 1.2px solid var(--auth-card-border); border-radius: var(--auth-radius-20); background: var(--auth-card-background); box-shadow: var(--auth-card-shadow), inset 0 2px 4px var(--auth-card-inset-highlight); backdrop-filter: blur(15px); }
.login-card__highlight { position: absolute; pointer-events: none; z-index: -1; }
.login-card__highlight--top { top: 1.8px; left: 30px; width: calc(100% - 60px); height: 2px; background: linear-gradient(90deg, transparent, var(--auth-card-highlight), transparent); }
.login-card__highlight--side { top: 51px; left: 1.8px; width: 2px; height: 335px; background: linear-gradient(180deg, transparent, var(--auth-card-side-highlight) 40%, transparent); }
.login-card__brand { display: flex; align-items: center; justify-content: center; height: 40px; margin-bottom: var(--auth-spacing-32); }
.login-card__brand img { display: block; width: 136px; height: 40px; }
@media (max-width: 480px) { .login-card { padding: var(--auth-spacing-24); } }
</style>
