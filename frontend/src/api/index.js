import axios from 'axios'
import store from '../store'
import { useAuthStore } from '../stores/auth'
import router from '../router'
import i18nInstance from '../i18n'
import { normalizeApiError, notifyApiError } from '../utils/apiError'
import { pageOwnsAuthError } from './authFlowPolicy.mjs'

function getCookieValue (name) {
  const escaped = String(name || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const m = document.cookie.match(new RegExp(`(?:^|;\\s*)${escaped}=([^;]*)`))
  return m ? decodeURIComponent(m[1]) : ''
}

function getCurrentSeriesId () {
  const raw = store.getters['seriesContext/currentSeriesId']
  const num = Number.parseInt(raw, 10)
  return Number.isInteger(num) && num > 0 ? num : null
}

function withCurrentSeriesParams (params = {}) {
  const seriesId = getCurrentSeriesId()
  if (!seriesId || Object.prototype.hasOwnProperty.call(params, 'series_id')) {
    return params
  }
  return { ...params, series_id: seriesId }
}

function withCurrentSeriesData (data = {}) {
  const seriesId = getCurrentSeriesId()
  if (!seriesId || Object.prototype.hasOwnProperty.call(data, 'series_id')) {
    return data
  }
  return { ...data, series_id: seriesId }
}

// 创建axios实例
const api = axios.create({
  baseURL: '/api',
  withCredentials: true,
  timeout: 120000 // 增加到2分钟，支持大量日志文件的批量查询
})

let refreshPromise = null

async function refreshAccessTokenOnce () {
  if (!refreshPromise) {
    refreshPromise = useAuthStore().refreshToken()
      .finally(() => {
        refreshPromise = null
      })
  }
  return refreshPromise
}

// 请求拦截器
api.interceptors.request.use(
  config => {
    const token = useAuthStore().token
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }
    // 添加 Accept-Language 头，让后端知道前端需要的语言
    const currentLang = i18nInstance.global.locale.value || 'zh-CN'
    const langHeader = currentLang.startsWith('en') ? 'en' : 'zh'
    config.headers['Accept-Language'] = langHeader
    const csrfToken = getCookieValue('csrf_token')
    if (csrfToken) {
      config.headers['X-CSRF-Token'] = csrfToken
    }
    return config
  },
  error => Promise.reject(error)
)

// 响应拦截器
api.interceptors.response.use(
  response => response,
  async error => {
    const silent = error.config?._silentError === true
    normalizeApiError(error)
    if (error.config?._authBootstrap || pageOwnsAuthError(error.config)) return Promise.reject(error)
    // 静默请求仍须对 401 走刷新重试（如 SmartSearch 知识库配图），否则 token 将过期时所有 _silentError 请求直接失败且无刷新
    if (silent && (!error.response || error.response.status !== 401)) {
      return Promise.reject(error)
    }
    if (error.response) {
      const { status, data } = error.response
      switch (status) {
        case 423:
          if (!silent && (error.config?.url?.includes('/auth/local-login') || error.config?.url?.includes('/auth/emergency-login'))) {
            const mins = Math.ceil((data?.retryAfter ?? 900) / 60)
            notifyApiError(error, data?.message || i18nInstance.global.t('auth.loginLocked', { minutes: mins }))
          }
          break
        case 401:
          if (error.config?.url?.includes('/auth/local-login') || error.config?.url?.includes('/auth/emergency-login')) {
            if (!silent) {
              notifyApiError(error, data?.message || i18nInstance.global.t('auth.invalidCredentials'))
            }
          } else if (error.config?.url?.includes('/auth/refresh')) {
            if (!silent) {
              notifyApiError(error, i18nInstance.global.t('auth.tokenExpired'))
            }
            useAuthStore().logout()
            router.push('/login')
          } else if (!error.config?._retry) {
            error.config._retry = true
            try {
              await refreshAccessTokenOnce()
              const token = useAuthStore().token
              if (token) {
                error.config.headers = error.config.headers || {}
                error.config.headers.Authorization = `Bearer ${token}`
              }
              return api.request(error.config)
            } catch (_) {
              if (!silent) {
                notifyApiError(error, i18nInstance.global.t('auth.tokenExpired'))
              }
              useAuthStore().logout()
              router.push('/login')
            }
          } else {
            if (!silent) {
              notifyApiError(error, i18nInstance.global.t('auth.tokenExpired'))
            }
            useAuthStore().logout()
            router.push('/login')
          }
          break
        default:
          break
      }
    }
    return Promise.reject(error)
  }
)

// API模块
const auth = {
  loginOptions: (config = {}) => api.get('/auth/login-options', config),
  getCaptcha: (config = {}) => api.get('/auth/captcha', config),
  login: (credentials, config = {}) => api.post('/auth/local-login', credentials, config),
  emergencyLogin: (credentials, config = {}) => api.post('/auth/emergency-login', credentials, config),
  me: (config = {}) => api.get('/auth/me', config),
  dingtalkLogin: (authCode, rememberMe = true, config = {}) => api.post('/auth/dingtalk-login', { authCode, rememberMe }, config),
  createDingtalkQrSession: () => api.post('/auth/dingtalk/qr-session', {}, { _authFlow: true }),
  getDingtalkQrStatus: () => api.get('/auth/dingtalk/qr/status', { _silentError: true, _authFlow: true }),
  claimDingtalkQrSession: () => api.post('/auth/dingtalk/qr/claim', {}, { _silentError: true, _authFlow: true }),
  completeInitialPassword: (password) => api.post('/auth/complete-initial-password', { password }),
  refresh: (config = {}) => api.post('/auth/refresh', {}, { _silentError: true, ...config }),
  logout: () => api.post('/auth/logout', {}, { _silentError: true })
}

const errorCodes = {
  getList: (params) => api.get('/error-codes', { params: withCurrentSeriesParams(params) }),
  create: (data) => api.post('/error-codes', withCurrentSeriesData(data)),
  update: (id, data) => api.put(`/error-codes/${id}`, withCurrentSeriesData(data)),
  delete: (id) => api.delete(`/error-codes/${id}`),
  getByCodeAndSubsystem: (code, subsystem) => api.get('/error-codes/by-code', {
    params: withCurrentSeriesParams({ code, subsystem })
  }),
  exportMultiXML: (languages = 'zh') => api.get('/error-codes/export/multi-xml', {
    params: withCurrentSeriesParams({ languages }),
    responseType: 'json'
  }),
  // 获取故障码的指定语言的多语言内容（技术说明字段）
  getI18nByLang: (id, lang) => api.get(`/error-codes/${id}/i18n`, {
    params: { lang }
  }),
  // 保存故障码的指定语言的多语言内容（技术说明字段）
  saveI18nByLang: (id, lang, data) => api.put(`/error-codes/${id}/i18n`, {
    lang,
    ...data
  }),
  // 自动翻译故障码的技术说明字段
  autoTranslateI18n: (id, lang, overwrite = false) => api.post(`/error-codes/${id}/i18n/auto-translate`, {
    lang,
    overwrite
  }),
  // 技术排查方案：获取/更新/上传图片
  getTechSolution: (id) => api.get(`/error-codes/${id}/tech-solution`),
  updateTechSolution: (id, data) => api.put(`/error-codes/${id}/tech-solution`, data),
  uploadTechImages: (formData) => api.post('/error-codes/tech-solution/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
  }),
  cleanupTempFiles: (urls) => api.post('/error-codes/tech-solution/cleanup-temp', { urls })
}

const i18nErrorCodes = {
  getList: (params) => api.get('/i18n-error-codes', { params: withCurrentSeriesParams(params) }),
  upsert: (data) => api.post('/i18n-error-codes', withCurrentSeriesData(data)),
  delete: (id) => api.delete(`/i18n-error-codes/${id}`),
  batchImport: (data) => api.post('/i18n-error-codes/batch-import', withCurrentSeriesData(data)),
  uploadCSV: (formData) => {
    const payload = formData
    const seriesId = getCurrentSeriesId()
    if (seriesId && payload && !payload.has('series_id')) {
      payload.append('series_id', String(seriesId))
    }
    return api.post('/i18n-error-codes/upload-csv', payload, {
      headers: { 'Content-Type': 'multipart/form-data' }
    })
  },
  getLanguages: () => api.get('/i18n-error-codes/languages'),
  getSubsystems: (params = {}) => api.get('/i18n-error-codes/subsystems', { params: withCurrentSeriesParams(params) })
}

const logs = {
  getList: (params, config = {}) => api.get('/logs', { params, ...config }),
  getByDevice: (params, config = {}) => api.get('/logs/by-device', { params: withCurrentSeriesParams(params), ...config }),
  getTimeFilters: (params, config = {}) => api.get('/logs/time-filters', { params, ...config }),
  upload: (formData, config = {}) => api.post('/logs/upload', formData, {
    ...(config || {}),
    headers: {
      'Content-Type': 'multipart/form-data',
      ...((config && config.headers) || {})
    }
  }),
  parse: (id) => api.post(`/logs/${id}/parse`),
  reparse: (id) => api.post(`/logs/${id}/reparse`),
  delete: (id) => api.delete(`/logs/${id}`),
  batchDelete: (logIds) => api.delete('/logs/batch', { data: { logIds } }),
  batchDownload: (logIds) => api.post('/logs/batch/download', { logIds }),
  getBatchDownloadTaskStatus: (taskId) => api.get(`/logs/batch/download/${taskId}/status`),
  batchReparse: (logIds) => api.post('/logs/batch/reparse', { logIds }),
  getEntries: (id) => api.get(`/logs/${id}/entries`),
  getBatchEntries: (params, signal = null) => api.get('/logs/entries/batch', {
    params,
    signal // 支持 AbortController
  }),
  /** 仅拉取当前筛选条件下的行 ID（log_id, version, row_index），用于「全部标记」等，单次请求避免 429 */
  getBatchEntryIds: (params) => api.get('/logs/entries/batch', {
    params: { ...params, ids_only: 1, limit: 50000, page: 1 }
  }),
  getStatistics: (params) => api.get('/logs/entries/statistics', { params }),
  getVisualizationData: (params) => api.get('/logs/entries/visualization', { params }),
  exportBatchEntries: (params) => api.get('/logs/entries/export', { params }),
  getExportCsvTaskStatus: (taskId) => api.get(`/logs/entries/export/${taskId}/status`),
  getActiveTasks: (config = {}) => api.get('/logs/tasks/active', config),
  autoFillDeviceId: (data) => api.post('/logs/auto-fill/device-id', data, { _silentError: true }),
  autoFillKey: (data) => api.post('/logs/auto-fill/key', data, { _silentError: true }),
  autoFillDeviceModel: (deviceNumber, seriesId) => api.get('/logs/auto-fill/device-model', {
    params: { deviceNumber, seriesId }
  }),
  getSearchTemplates: () => api.get('/logs/search-templates'),
  importSearchTemplates: (templates) => api.post('/logs/search-templates/import', { templates }),
  nlToBatchFilters: (payload) => api.post('/logs/entries/batch/nl-to-filters', payload)
}

const audit = {
  getList: (params) => api.get('/audit-logs', { params, _silentError: true }),
  getEventDefinitions: () => api.get('/audit-event-definitions', { _silentError: true }),
  exportCsv: (filters) => api.post('/audit-logs/export', { filters, format: 'csv' }, {
    responseType: 'blob',
    _silentError: true
  })
}

const users = {
  getList: (params) => api.get('/users', { params }),
  create: (data) => api.post('/users', data),
  update: (id, data) => api.put(`/users/${id}`, data),
  delete: (id) => api.delete(`/users/${id}`),
  getRoles: (id) => api.get(`/users/${id}/roles`),
  replaceRoles: (id, roleIds) => api.put(`/users/${id}/roles`, { roleIds })
}

const roles = {
  getList: (params) => api.get('/roles', { params }),
  create: (data) => api.post('/roles', data),
  update: (id, data) => api.patch(`/roles/${id}`, data),
  delete: (id) => api.delete(`/roles/${id}`)
}

const permissions = {
  getList: () => api.get('/permissions')
}

const analysisCategories = {
  getList: (params) => api.get('/analysis-categories', { params }),
  create: (data) => api.post('/analysis-categories', data),
  update: (id, data) => api.put(`/analysis-categories/${id}`, data),
  delete: (id) => api.delete(`/analysis-categories/${id}`),
  getPresets: () => api.get('/analysis-categories/presets')
}

// Fault case status dictionary (MySQL)
const faultCaseStatuses = {
  getList: (params) => api.get('/fault-case-statuses', { params }),
  create: (data) => api.post('/fault-case-statuses', data),
  update: (id, data) => api.put(`/fault-case-statuses/${id}`, data),
  delete: (id) => api.delete(`/fault-case-statuses/${id}`),
  getMappings: (statusId) => api.get(`/fault-case-statuses/${statusId}/mappings`),
  createMapping: (statusId, data) => api.post(`/fault-case-statuses/${statusId}/mappings`, data),
  updateMapping: (mappingId, data) => api.put(`/fault-case-statuses/mappings/${mappingId}`, data),
  deleteMapping: (mappingId) => api.delete(`/fault-case-statuses/mappings/${mappingId}`)
}

// Fault case module dictionary (MySQL)
const faultCaseModules = {
  getList: (params) => api.get('/fault-case-modules', { params }),
  create: (data) => api.post('/fault-case-modules', data),
  update: (id, data) => api.put(`/fault-case-modules/${id}`, data),
  delete: (id) => api.delete(`/fault-case-modules/${id}`),
  getMappings: (moduleId) => api.get(`/fault-case-modules/${moduleId}/mappings`),
  createMapping: (moduleId, data) => api.post(`/fault-case-modules/${moduleId}/mappings`, data),
  updateMapping: (mappingId, data) => api.put(`/fault-case-modules/mappings/${mappingId}`, data),
  deleteMapping: (mappingId) => api.delete(`/fault-case-modules/mappings/${mappingId}`)
}

const i18n = {
  getList: (params) => api.get('/i18n', { params }),
  create: (data) => api.post('/i18n', data),
  update: (id, data) => api.put(`/i18n/${id}`, data),
  delete: (id) => api.delete(`/i18n/${id}`)
}

const surgeryStatistics = {
  getList: (params) => api.get('/surgery-statistics', { params }),
  analyzeSortedEntries: (payload) => {
    const body = Array.isArray(payload)
      ? { logEntries: payload }
      : { ...(payload || {}) }
    return api.post('/surgery-statistics/analyze-sorted-entries', body)
  },
  analyzeByLogIds: (logIds, includePostgreSQLStructure = false, timezoneOffsetMinutes = null, options = {}) =>
    api.post('/surgery-statistics/analyze-by-log-ids', { logIds, includePostgreSQLStructure, timezoneOffsetMinutes, ...options }),
  analyzeByDeviceRange: (deviceId, startTime, endTime, includePostgreSQLStructure = false, timezoneOffsetMinutes = null, options = {}) =>
    api.post('/surgery-statistics/analyze-by-device-range', {
      deviceId,
      startTime,
      endTime,
      includePostgreSQLStructure,
      timezoneOffsetMinutes,
      ...options
    }),
  getAnalysisTaskStatus: (taskId, config = {}) => api.get(`/surgery-statistics/task/${taskId}`, config),
  getUserAnalysisTasks: () => api.get('/surgery-statistics/tasks'),
  getActiveTasks: (config = {}) => api.get('/surgery-statistics/tasks/active', config),
  exportReport: (id) => api.get(`/surgery-statistics/${id}/export`, { responseType: 'blob' }),
  exportPostgreSQLData: (params) => api.get('/surgery-statistics/export/postgresql', { params }),
  exportSingleSurgeryData: (surgeryData) => api.post('/surgery-statistics/export-single', surgeryData),
  confirmOverrideSurgeryData: (surgeryData, confirmOverride = true) => api.post('/surgery-statistics/confirm-override', { surgeryData, confirmOverride }),
  getPostgreSQLSurgeries: (params) => api.get('/surgery-statistics/postgresql', { params }),
  getPendingExports: (params) => api.get('/surgery-statistics/pending-exports', { params }),
  getPendingExportDetail: (id, params) => api.get(`/surgery-statistics/pending-exports/${id}`, { params }),
  resolvePendingExport: (id, action) => api.post(`/surgery-statistics/pending-exports/${id}/resolve`, { action })
}

// Surgeries CRUD (PostgreSQL persisted)
const surgeries = {
  list: (params, config = {}) => api.get('/surgeries', { params, ...config }),
  getByDevice: (params, config = {}) => api.get('/surgeries/by-device', { params: withCurrentSeriesParams(params), ...config }),
  getAnalysisTaskMeta: (params, config = {}) => api.get('/surgeries/analysis-task-meta', { params, ...config }),
  removeAnalysisTaskMeta: (id) => api.delete(`/surgeries/analysis-task-meta/${id}`),
  get: (id, params) => api.get(`/surgeries/${id}`, { params }),
  batchDelete: (surgeryIds) => api.delete('/surgeries/batch', { data: { surgeryIds } }),
  remove: (id) => api.delete(`/surgeries/${id}`),
  getLogEntriesByRange: (id) => api.get(`/surgeries/${id}/log-entries`),
  getTimeFilters: (params, config = {}) => api.get('/surgeries/time-filters', { params, ...config })
}

const devices = {
  getList: (params) => api.get('/devices', { params }),
  getNumberSuffixes: () => api.get('/devices/number-suffixes'),
  create: (data) => api.post('/devices', data),
  updateHospital: (id, hospitalId) => api.patch(`/devices/${id}/hospital`, { hospitalId }),
  delete: (id) => api.delete(`/devices/${id}`),
  lookupKey: (key, at) => api.post('/device-key-lookups', { key, at }, { _silentError: true }),
  // 密钥管理
  getKeys: (deviceId, params) => api.get(`/devices/${deviceId}/keys`, { params }),
  createKey: (deviceId, data) => api.post(`/devices/${deviceId}/keys`, data),
  updateKey: (deviceId, keyId, data) => api.patch(`/devices/${deviceId}/keys/${keyId}`, data),
  deleteKey: (deviceId, keyId) => api.delete(`/devices/${deviceId}/keys/${keyId}`)
}

const hospitals = {
  suggest: (params) => api.get('/hospitals/suggestions', { params, _silentError: true }),
  getList: (params) => api.get('/hospitals', { params }),
  resolveOrCreate: (data) => api.post('/hospitals/resolve-or-create', data),
  rename: (id, name) => api.patch(`/hospitals/${id}/name`, { name }),
  setActive: (id, active) => api.patch(`/hospitals/${id}/status`, { active }),
  delete: (id) => api.delete(`/hospitals/${id}`)
}

const geo = {
  getCountries: (params) => api.get('/geo/countries', { params }),
  getRegions: (params) => api.get('/geo/regions', { params })
}

// Device model dictionary (MySQL)
const deviceModels = {
  getList: (params) => api.get('/device-models', { params }),
  create: (data) => api.post('/device-models', data),
  setActive: (id, active) => api.patch(`/device-models/${id}/status`, { active }),
  delete: (id) => api.delete(`/device-models/${id}`)
}

const deviceSeries = {
  getList: (params) => api.get('/device-series', { params })
}

// Motion data APIs
const motionData = {
  getConfig: () => api.get('/motion-data/config'),
  getConfigClassified: () => api.get('/motion-data/config/classified'),
  getDhModel: () => api.get('/motion-data/dh-model'),
  upload: (formData) => api.post('/motion-data/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
  }),
  batchUpload: (formData) => api.post('/motion-data/batch-upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
  }),
  // Metadata list & manage
  listFiles: (params) => api.get('/motion-data/files', { params }),
  listFilesByDevice: (params) => api.get('/motion-data/files/by-device', { params: withCurrentSeriesParams(params) }),
  getTimeFilters: (params) => api.get('/motion-data/files/time-filters', { params }),
  deleteFile: (id) => api.delete(`/motion-data/files/${id}`),
  batchDeleteFiles: (ids) => api.post('/motion-data/files/batch-delete', { ids }),
  batchDownloadRawZip: (ids) => api.post('/motion-data/files/batch-download/raw', { ids }),
  preview: (id, params) => api.get(`/motion-data/${id}/preview`, { params }),
  getSeries: (id, params, signal = null) => api.get(`/motion-data/files/${id}/series`, { params, signal }),
  batchDownloadCsv: (fileIds) => api.post('/motion-data/batch-download-csv', { fileIds }),
  batchDownload: (fileIds) => api.post('/motion-data/batch-download', { fileIds, format: 'csv' }),
  getUserTasks: () => api.get('/motion-data/tasks'), // 获取用户所有任务（用于恢复）
  getActiveTasks: (config = {}) => api.get('/motion-data/tasks/active', config),
  getTaskStatus: (taskId) => api.get(`/motion-data/task/${taskId}`)
}

const feedback = {
  create: (formData) => api.post('/feedback', formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
  }),
  getList: (params) => api.get('/feedback', { params }),
  getDetail: (id) => api.get(`/feedback/${id}`),
  updateStatus: (id, status) => api.put(`/feedback/${id}/status`, { status })
}

const dashboard = {
  getStats: () => api.get('/dashboard/stats')
}

const explanations = {
  preview: (payload) => api.post('/explanations/preview', withCurrentSeriesData(payload)),
  previewBatch: (payload) => api.post('/explanations/preview-batch', withCurrentSeriesData(payload), { _silentError: true })
}

// 监控API
const monitoring = {
  getOverview: () => api.get('/monitoring/overview'),
  getMetricsHistory: (params) => api.get('/monitoring/metrics/history', { params }),
  getRealtimeMetrics: () => api.get('/monitoring/metrics/realtime'),
  getAlerts: () => api.get('/monitoring/alerts'),
  getAlertsHistory: (params) => api.get('/monitoring/alerts/history', { params }),
  setAlertThresholds: (thresholds) => api.post('/monitoring/alerts/thresholds', { thresholds }),
  setClusterMode: (mode) => api.post('/monitoring/cluster/mode', { mode })
}

// Fault cases (MongoDB)
const faultCases = {
  latest: (params) => api.get('/fault-cases/latest', { params }),
  search: (params) => api.get('/fault-cases/search', { params }),
  get: (id) => api.get(`/fault-cases/${id}`),
  create: (data) => api.post('/fault-cases', data),
  update: (id, data) => api.put(`/fault-cases/${id}`, data),
  delete: (id) => api.delete(`/fault-cases/${id}`),
  uploadAttachments: (formData) => api.post('/fault-cases/attachments/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
  }),
  cleanupTempFiles: (urls) => api.post('/fault-cases/attachments/cleanup-temp', { urls }),
  // i18n
  getI18nByLang: (id, lang) => api.get(`/fault-cases/${id}/i18n`, { params: { lang } }),
  saveI18nByLang: (id, lang, data) => api.put(`/fault-cases/${id}/i18n`, { lang, ...data }),
  autoTranslateI18n: (id, lang, overwrite = false) => api.post(`/fault-cases/${id}/i18n/auto-translate`, { lang, overwrite })
}

// Jira integration (proxy via backend)
const jira = {
  search: (params) => api.get('/jira/search', { params }),
  searchMixed: (params) => api.get('/jira/search-mixed', { params }),
  getIssue: (key) => api.get(`/jira/issue/${encodeURIComponent(String(key || '').trim())}`),
  previewAttachments: (key) => api.get(`/jira/issue/${encodeURIComponent(String(key || '').trim())}/attachments/preview`),
  importAttachments: (key) => api.post(`/jira/issue/${encodeURIComponent(String(key || '').trim())}/attachments/import`)
}

// Smart Search (aggregated)
const smartSearch = {
  search: (payload) => api.post('/smart-search/search', payload),
  getLlmProviders: () => api.get('/smart-search/llm/providers'),
  // 对话管理
  getConversations: (params) => api.get('/smart-search/conversations', { params }),
  getConversation: (id) => api.get(`/smart-search/conversations/${id}`),
  createConversation: (data) => api.post('/smart-search/conversations', data),
  updateConversation: (id, data) => api.put(`/smart-search/conversations/${id}`, data),
  deleteConversation: (id) => api.delete(`/smart-search/conversations/${id}`)
}

const agent = {
  execute: (payload) => api.post('/agent/execute', payload),
  getAssetPolicy: () => api.get('/agent/assets/policy'),
  uploadAssets: (formData, config = {}) => api.post('/agent/assets/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    ...(config || {})
  }),
  getTask: (taskId) => api.get(`/agent/tasks/${taskId}`),
  listConversations: (params) => api.get('/agent/conversations', { params }),
  getConversationMessages: (instanceId) =>
    api.get(`/agent/conversations/${encodeURIComponent(String(instanceId || '').trim())}/messages`),
  markLogUploadCompleted: (instanceId, payload = {}) =>
    api.post(`/agent/conversations/${encodeURIComponent(String(instanceId || '').trim())}/log-upload-completed`, payload),
  deleteConversation: (instanceId) =>
    api.delete(`/agent/conversations/${encodeURIComponent(String(instanceId || '').trim())}`)
}

// Knowledge base (KB)
const kb = {
  status: () => api.get('/kb/status'),
  listDocuments: (params) => api.get('/kb/documents', { params }),
  search: (params) => api.get('/kb/search', { params }),
  uploadDocuments: (formData) => api.post('/kb/documents/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
  }),
  // KB file types (tags)
  listFileTypes: (params) => api.get('/kb/file-types', { params }),
  createFileType: (data) => api.post('/kb/file-types', data),
  updateFileType: (id, data) => api.put(`/kb/file-types/${id}`, data),
  deleteFileType: (id) => api.delete(`/kb/file-types/${id}`),
  deleteDocument: (id) => api.delete(`/kb/documents/${id}`),
  rebuildDocument: (id) => api.post(`/kb/documents/${id}/rebuild`),
  getChunkContent: (docId, chunkNo) => api.get(`/kb/chunks/${docId}/${chunkNo}`)
}

export default {
  auth,
  errorCodes,
  i18nErrorCodes,
  logs,
  audit,
  users,
  roles,
  permissions,
  analysisCategories,
  faultCaseStatuses,
  faultCaseModules,
  i18n,
  surgeryStatistics,
  devices,
  hospitals,
  geo,
  deviceModels,
  deviceSeries,
  motionData,
  feedback,
  dashboard,
  explanations,
  surgeries,
  monitoring,
  faultCases,
  jira,
  smartSearch,
  agent,
  kb
}
