'use strict';

const MAC = /^(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}$/i;
const PRIVATE_KEY_FIELDS = new Set([
  'xdecryptkey', 'decryptkey', 'resolveddecryptkey', 'keyvalue', 'keyid',
  'dbkey', 'userkey', 'devicekey', 'decryptcasemask', 'keylockhash', 'keysourceref'
]);

function validateMacAddress(value) {
  return typeof value === 'string' && MAC.test(value.trim());
}

function normalizeMacAddress(value) {
  return validateMacAddress(value) ? value.trim().replace(/-/g, ':').toUpperCase() : '';
}

function maskDeviceKeys(text) {
  return String(text ?? '').replace(/(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}/gi, '**:**:**:**:**:**');
}

// Used only at serialization boundaries. Queue/tool payloads can nest user
// messages, headers and JSON-encoded arguments several levels deep.
function stringifyKeyMetadata(value) {
  return maskDeviceKeys(JSON.stringify(value, (field, item) =>
    PRIVATE_KEY_FIELDS.has(field.replace(/[-_]/g, '').toLowerCase()) ? undefined : item));
}

function redactKeyMetadata(value) {
  return value == null ? value : JSON.parse(stringifyKeyMetadata(value));
}

module.exports = { validateMacAddress, normalizeMacAddress, maskDeviceKeys, redactKeyMetadata, stringifyKeyMetadata };
