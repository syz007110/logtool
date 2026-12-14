<template>
  <el-button @click="open = true">{{ t('devices.lookupKey') }}</el-button>
  <el-dialog v-model="open" :title="t('devices.lookupKey')" width="min(480px, 95vw)" @close="reset">
    <el-form label-position="top" @submit.prevent="lookup">
      <el-form-item :label="t('devices.keyValue')" :error="error">
        <el-input v-model="key" type="password" autocomplete="off" :placeholder="t('devices.keyExample')" @input="invalidate" />
      </el-form-item>
      <el-form-item :label="t('devices.lookupAt')">
        <el-date-picker v-model="at" type="datetime" format="YYYY-MM-DD HH:00" clearable
          :placeholder="t('devices.lookupCurrentHour')" @change="invalidate" />
      </el-form-item>
      <el-button native-type="submit" type="primary" :loading="busy">{{ t('shared.search') }}</el-button>
    </el-form>
    <el-descriptions v-if="device" :column="1" border class="lookup-result">
      <el-descriptions-item :label="t('shared.deviceId')">{{ device.deviceNumber }}</el-descriptions-item>
      <el-descriptions-item :label="t('devices.deviceSeries')">{{ device.seriesCode || t('shared.unknown') }}</el-descriptions-item>
      <el-descriptions-item :label="t('devices.deviceModel')">{{ device.deviceModel || t('shared.unknown') }}</el-descriptions-item>
      <el-descriptions-item :label="t('devices.hospital')">{{ device.hospitalName || t('shared.unknown') }}</el-descriptions-item>
    </el-descriptions>
  </el-dialog>
</template>

<script setup>
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import api from '@/api'
import { DEVICE_KEY_FORMAT } from '@/utils/deviceKey.mjs'

const { t } = useI18n()
const open = ref(false)
const key = ref('')
const at = ref(null)
const busy = ref(false)
const device = ref(null)
const error = ref('')
let sequence = 0

function invalidate () {
  sequence++
  device.value = null
  error.value = ''
  busy.value = false
}

function reset () {
  invalidate()
  key.value = ''
  at.value = null
}

async function lookup () {
  invalidate()
  if (!DEVICE_KEY_FORMAT.test(key.value.trim())) {
    error.value = t('devices.rules.deviceKeyMac')
    return
  }
  const seq = sequence
  busy.value = true
  try {
    const { data } = await api.devices.lookupKey(key.value.trim(), at.value?.toISOString())
    if (sequence === seq) device.value = data.device
  } catch (e) {
    if (sequence !== seq) return
    const messages = { DEVICE_KEY_NOT_FOUND: 'devices.lookupNotFound', DEVICE_KEY_AMBIGUOUS: 'devices.lookupAmbiguous',
      DEVICE_KEY_INVALID: 'devices.rules.deviceKeyMac' }
    error.value = t(messages[e.response?.data?.code] || 'shared.messages.loadFailed')
  } finally {
    if (sequence === seq) busy.value = false
  }
}
</script>

<style scoped>
.lookup-result { margin-top: 16px; }
</style>
