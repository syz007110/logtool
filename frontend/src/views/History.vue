<template>
  <div class="history-container">
    <el-card class="main-card">
      <el-form class="action-bar" :inline="true" @submit.prevent="applyFilters">
        <div class="audit-filters">
          <el-date-picker
            v-model="dateRange"
            type="datetimerange"
            :start-placeholder="$t('audit.from')"
            :end-placeholder="$t('audit.to')"
            :aria-label="$t('audit.timeRange')"
          />
          <el-select
            v-if="canRead && eventDefinitions.length"
            v-model="eventCode"
            :placeholder="$t('audit.eventCode')"
            :aria-label="$t('audit.eventCode')"
            clearable
            filterable
          >
            <el-option
              v-for="event in eventDefinitions"
              :key="event.eventCode"
              :value="event.eventCode"
              :label="`${event.eventCode} · ${event.summary}`"
            />
          </el-select>
          <el-input
            v-else
            v-model.trim="eventCode"
            :placeholder="$t('audit.eventCode')"
            :aria-label="$t('audit.eventCode')"
            maxlength="100"
            clearable
          />
          <el-input
            v-model.trim="actorUserId"
            :placeholder="$t('audit.actorUserId')"
            :aria-label="$t('audit.actorUserId')"
            inputmode="numeric"
            clearable
          />
          <el-input
            v-model.trim="actorUsername"
            :placeholder="$t('audit.actorUsername')"
            :aria-label="$t('audit.actorUsername')"
            maxlength="100"
            clearable
          />
        </div>
        <div class="action-section">
          <el-button v-if="canRead" type="primary" native-type="submit" :loading="loading">
            <el-icon><Refresh /></el-icon>
            {{ $t('shared.search') }}
          </el-button>
          <el-button :disabled="loading" @click="resetFilters">{{ $t('shared.reset') }}</el-button>
          <el-button v-if="canExport" :loading="exporting" :disabled="loading || (canRead && filtersChanged)" @click="exportCsv">
            {{ $t('audit.exportCsv') }}
          </el-button>
        </div>
      </el-form>

      <template v-if="canRead">
        <div class="table-container">
          <el-table v-loading="loading" :data="records" row-key="eventId" :height="tableHeight">
            <el-table-column prop="eventCode" :label="$t('audit.eventCode')" min-width="200" show-overflow-tooltip />
            <el-table-column prop="summary" :label="$t('history.description')" min-width="200" show-overflow-tooltip />
            <el-table-column :label="$t('history.user')" min-width="140">
              <template #default="{ row }">{{ row.actor.username || $t(actorLabels[row.actor.type]) }}</template>
            </el-table-column>
            <el-table-column :label="$t('history.status')" width="110">
              <template #default="{ row }">
                <el-tag :type="outcomes[row.outcome].type" size="small">{{ $t(outcomes[row.outcome].label) }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column :label="$t('history.time')" min-width="165">
              <template #default="{ row }">{{ formatDate(row.occurredAt) }}</template>
            </el-table-column>
            <el-table-column :label="$t('history.details')" width="100" fixed="right">
              <template #default="{ row }">
                <el-button text size="small" @click="showDetails(row)">{{ $t('history.view') }}</el-button>
              </template>
            </el-table-column>
          </el-table>
        </div>

        <div class="pagination-wrapper">
          <el-pagination
            v-model:current-page="page"
            v-model:page-size="pageSize"
            :total="total"
            :page-sizes="[10, 20, 50, 100]"
            layout="total, sizes, prev, pager, next, jumper"
          />
        </div>
      </template>
    </el-card>

    <el-dialog v-model="showDetailsDialog" :title="$t('history.details')" width="700px">
      <template v-if="selectedRecord">
        <el-descriptions :column="1" border>
          <el-descriptions-item :label="$t('audit.eventCode')">{{ selectedRecord.eventCode }}</el-descriptions-item>
          <el-descriptions-item :label="$t('history.description')">{{ selectedRecord.summary }}</el-descriptions-item>
          <el-descriptions-item :label="$t('history.user')">
            {{ selectedRecord.actor.username || $t(actorLabels[selectedRecord.actor.type]) }}
          </el-descriptions-item>
          <el-descriptions-item :label="$t('audit.actorUserId')">{{ selectedRecord.actor.userId || '—' }}</el-descriptions-item>
          <el-descriptions-item :label="$t('history.status')">{{ $t(outcomes[selectedRecord.outcome].label) }}</el-descriptions-item>
          <el-descriptions-item v-if="selectedRecord.reasonCode" :label="$t('audit.reasonCode')">{{ selectedRecord.reasonCode }}</el-descriptions-item>
          <el-descriptions-item v-if="selectedRecord.target" :label="$t('audit.target')">
            {{ selectedRecord.target.type }} · {{ selectedRecord.target.id }}
          </el-descriptions-item>
          <el-descriptions-item :label="$t('history.time')">{{ formatDate(selectedRecord.occurredAt) }}</el-descriptions-item>
          <el-descriptions-item v-if="selectedRecord.request" :label="$t('audit.requestId')">{{ selectedRecord.request.requestId || '—' }}</el-descriptions-item>
          <el-descriptions-item v-if="selectedRecord.request" :label="$t('history.ip')">{{ selectedRecord.request.ip || '—' }}</el-descriptions-item>
          <el-descriptions-item v-if="selectedRecord.request" :label="$t('history.userAgent')">{{ selectedRecord.request.userAgent || '—' }}</el-descriptions-item>
        </el-descriptions>
        <div v-if="Object.keys(selectedRecord.details).length" class="details-section">
          <h4>{{ $t('history.moreDetails') }}</h4>
          <pre>{{ JSON.stringify(selectedRecord.details, null, 2) }}</pre>
        </div>
      </template>
      <template #footer>
        <el-button @click="showDetailsDialog = false">{{ $t('shared.close') }}</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { Refresh } from '@element-plus/icons-vue'
import { useI18n } from 'vue-i18n'
import { useStore } from 'vuex'
import api from '../api'
import { notifyApiError } from '@/utils/apiError'
import { getTableHeight } from '@/utils/tableHeight'

const { t, locale } = useI18n()
const store = useStore()
const canRead = computed(() => store.getters['auth/hasPermission']('audit:read'))
const canExport = computed(() => store.getters['auth/hasPermission']('audit:export'))
const tableHeight = computed(() => getTableHeight('basic'))
const actorLabels = { USER: 'history.user', SYSTEM: 'audit.actorSystem', ANONYMOUS: 'audit.actorAnonymous' }
const outcomes = {
  SUCCESS: { type: 'success', label: 'history.statusSuccess' },
  DENIED: { type: 'warning', label: 'audit.denied' },
  FAILURE: { type: 'danger', label: 'history.statusFailed' }
}

const loading = ref(false)
const exporting = ref(false)
const records = ref([])
const eventDefinitions = ref([])
const page = ref(1)
const pageSize = ref(20)
const total = ref(0)
const selectedRecord = ref(null)
const showDetailsDialog = ref(false)
const dateRange = ref(null)
const eventCode = ref('')
const actorUserId = ref('')
const actorUsername = ref('')
const appliedFilters = ref({})
let requestSequence = 0

const draftFilters = computed(() => {
  const filters = {}
  if (dateRange.value?.length === 2) {
    filters.from = dateRange.value[0].toISOString()
    filters.to = dateRange.value[1].toISOString()
  }
  if (eventCode.value) filters.eventCode = eventCode.value
  if (actorUserId.value) filters.actorUserId = actorUserId.value
  if (actorUsername.value) filters.actorUsername = actorUsername.value
  return filters
})
const filtersChanged = computed(() => JSON.stringify(draftFilters.value) !== JSON.stringify(appliedFilters.value))

function validateFilters (filters) {
  if (filters.actorUserId && !/^[1-9][0-9]*$/.test(filters.actorUserId)) {
    ElMessage.error(t('audit.invalidActorUserId'))
    return false
  }
  if (filters.from && filters.to && filters.from >= filters.to) {
    ElMessage.error(t('audit.invalidTimeRange'))
    return false
  }
  return true
}

async function loadHistory () {
  if (!canRead.value) return
  const sequence = ++requestSequence
  loading.value = true
  try {
    const { data } = await api.audit.getList({ ...appliedFilters.value, page: page.value, limit: pageSize.value })
    if (sequence !== requestSequence) return
    records.value = data.items
    total.value = data.total
  } catch (error) {
    if (sequence !== requestSequence) return
    records.value = []
    total.value = 0
    notifyApiError(error, t('audit.loadFailed'))
  } finally {
    if (sequence === requestSequence) loading.value = false
  }
}

function applyFilters () {
  if (!canRead.value || !validateFilters(draftFilters.value)) return
  appliedFilters.value = draftFilters.value
  if (page.value === 1) loadHistory()
  else page.value = 1
}

function resetFilters () {
  dateRange.value = null
  eventCode.value = ''
  actorUserId.value = ''
  actorUsername.value = ''
  applyFilters()
}

async function exportCsv () {
  const filters = canRead.value ? appliedFilters.value : draftFilters.value
  if (exporting.value || !validateFilters(filters)) return
  exporting.value = true
  try {
    const { data } = await api.audit.exportCsv(filters)
    const url = URL.createObjectURL(data)
    const link = document.createElement('a')
    link.href = url
    link.download = `audit-logs-${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  } catch (error) {
    ElMessage.error(t(error.response?.status === 422 ? 'audit.exportLimitExceeded' : 'shared.messages.exportFailed'))
  } finally {
    exporting.value = false
  }
}

function formatDate (value) {
  return new Date(value).toLocaleString(locale.value)
}

function showDetails (record) {
  selectedRecord.value = record
  showDetailsDialog.value = true
}

watch(pageSize, () => { page.value = 1 })
watch([page, pageSize], loadHistory)

onMounted(async () => {
  if (!canRead.value) return
  loadHistory()
  try {
    const { data } = await api.audit.getEventDefinitions()
    eventDefinitions.value = data.items
  } catch (error) {
    notifyApiError(error, t('audit.eventDefinitionsFailed'))
  }
})
</script>

<style scoped>
.history-container {
  height: calc(100vh - 64px);
  background: rgb(var(--background));
  padding: 24px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.main-card {
  border-radius: var(--radius-lg);
  box-shadow: var(--card-shadow);
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.main-card :deep(.el-card__body) {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
  padding: 20px 20px 4px 20px; /* 底部 padding 减少到 4px */
}

.action-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 20px;
}

.audit-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.audit-filters :is(.el-select, .el-input) {
  width: 180px;
}

.action-section {
  display: flex;
}

/* 表格容器 - 固定表头 */
.table-container {
  flex: 1;
  overflow: hidden;
  min-height: 0;
  display: flex;
  flex-direction: column;
  width: 100%;
}

.table-container :deep(.el-table) {
  flex: 1;
  width: 100%;
}

.table-container :deep(.el-table__body-wrapper) {
  overflow-y: auto !important;
}

.pagination-wrapper {
  display: flex;
  justify-content: center;
  flex-shrink: 0;
  padding: 8px 0 12px 0; /* 上8px， 下12px */
  margin-top: auto;
  border-top: 1px solid rgb(var(--border));
  background: rgb(var(--background));
}

.details-section {
  margin-top: 20px;
}

.details-section h4 {
  margin-bottom: 10px;
  color: rgb(var(--text-primary));
}

.details-section pre {
  background: rgb(var(--bg-secondary));
  padding: 10px;
  border-radius: var(--radius-xs);
  font-size: 12px;
  overflow-x: auto;
  color: rgb(var(--text-primary));
}

</style>
