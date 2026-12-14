export const DEVICE_KEY_FORMAT = /^(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}$/i

// The edit field starts empty. Only an expressly supplied replacement is sent.
export function keyRowCommand (row) {
  const key = row.key_value.trim()
  const instant = value => new Date(value.replace(' ', 'T')).toISOString()
  return {
    ...(key ? { keyValue: key } : {}),
    validFrom: instant(row.valid_from_date),
    validTo: row.valid_to_date ? instant(row.valid_to_date) : null,
    description: row.description || '',
    priority: row.priority || 0
  }
}
