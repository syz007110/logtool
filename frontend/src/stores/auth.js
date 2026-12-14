import { defineStore } from 'pinia'
import api from '../api'
import { restoreSessionFromCookie } from './restoreSession.mjs'

export const useAuthStore = defineStore('auth', {
  state: () => ({
    // Access token deliberately stays only in memory. Do not add a persistence plugin.
    token: null,
    user: null,
    language: localStorage.getItem('language') || 'zh-CN'
  }),
  getters: {
    isAuthenticated: (state) => Boolean(state.token),
    mustChangePassword: (state) => Boolean(state.user?.mustChangePassword),
    userRole: (state) => state.user?.authorization?.roles?.[0] || null,
    currentUser: (state) => state.user,
    currentLanguage: (state) => state.language,
    hasPermission: (state) => (permission) => {
      const authorization = state.user?.authorization
      return Boolean(authorization?.isSuperAdmin || authorization?.permissions.includes(permission))
    }
  },
  actions: {
    applyLoginResult (response) {
      this.token = response.data.token
      this.user = response.data.user
      return response
    },
    async login (credentials, config = {}) { return this.applyLoginResult(await api.auth.login(credentials, config)) },
    async emergencyLogin (credentials, config = {}) { return this.applyLoginResult(await api.auth.emergencyLogin(credentials, config)) },
    async dingtalkLogin ({ authCode, rememberMe = true }, config = {}) { return this.applyLoginResult(await api.auth.dingtalkLogin(authCode, rememberMe, config)) },
    async refreshToken () {
      const response = await api.auth.refresh()
      this.token = response.data.token
      return response
    },
    async refreshMe () {
      const response = await api.auth.me()
      this.user = response.data.user
      return response
    },
    async restoreSession () {
      if (this.isAuthenticated) return true
      return restoreSessionFromCookie({
        refresh: () => api.auth.refresh({ _authBootstrap: true }),
        loadUser: () => api.auth.me({ _authBootstrap: true }),
        setToken: (token) => { this.token = token },
        setUser: (user) => { this.user = user },
        clear: () => { this.token = null; this.user = null }
      })
    },
    async completeInitialPassword (password) {
      const response = await api.auth.completeInitialPassword(password)
      this.token = response.data.token
      await this.refreshMe()
      return response
    },
    logout () {
      api.auth.logout().catch(() => {})
      this.token = null
      this.user = null
    },
    setLanguage (language) {
      this.language = language
      localStorage.setItem('language', language)
    }
  }
})
