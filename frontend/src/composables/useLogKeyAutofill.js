import { ref, watch } from 'vue'
import api from '@/api'

import { DEVICE_KEY_FORMAT } from '@/utils/deviceKey.mjs'
export { DEVICE_KEY_FORMAT }

export function useLogKeyAutofill ({ visible, fileNames, deviceNumber, decryptKey, seriesId, keyError, numberError }) {
  const storedKeyAvailable = ref(false)
  const suggestedNumber = ref('')
  const manualNumber = () => deviceNumber.value === suggestedNumber.value ? '' : deviceNumber.value.trim()

  // File selection can happen before or after typing. Invalidate only fields
  // populated by this lookup and discard replies for a previous selection.
  watch([visible, () => fileNames().join('\n'), () => decryptKey.value.trim(), manualNumber, seriesId], ([open, names, key, number, series], _, onCleanup) => {
    storedKeyAvailable.value = false
    if (!open) return
    if (suggestedNumber.value === deviceNumber.value) deviceNumber.value = ''
    suggestedNumber.value = ''
    if (!names || (key && number)) return
    const byKey = DEVICE_KEY_FORMAT.test(key)
    if (!byKey && (!series || !/^[a-z0-9]+(?:-[a-z0-9]+)+$/i.test(number))) return

    let active = true
    const timer = setTimeout(async () => {
      const files = fileNames()
      try {
        if (byKey) {
          const { data } = await api.logs.autoFillDeviceId({ key, fileNames: files })
          if (!active || !data.deviceNumber || (series && Number(series) !== data.seriesId)) return
          suggestedNumber.value = data.deviceNumber
          deviceNumber.value = data.deviceNumber
          numberError.value = ''
        } else {
          const { data } = await api.logs.autoFillKey({ deviceNumber: number, seriesId: series, fileNames: files })
          if (!active || !data.available) return
          storedKeyAvailable.value = true
          keyError.value = ''
        }
      } catch (_) { /* No unique match: leave the field available for manual input. */ }
    }, 400)
    onCleanup(() => { active = false; clearTimeout(timer) })
  })
  return storedKeyAvailable
}
