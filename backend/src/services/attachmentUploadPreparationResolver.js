const { lookupDeviceByKey, hasKeysAtHours, floorToHour } = require('./deviceKeyService');
const { deviceResolutionService } = require('./deviceResolutionService');
const { extractTimeFromFileName } = require('../utils/logTimeExtractor');
const { validateMacAddress } = require('../utils/deviceKeyFormat');
const { normalizeName, resolveNextAction, buildSummaryMessage } = require('./attachmentScanHelper');
const { readScanKey } = require('./attachmentScanKey');

function normalizePreparedFiles(files = []) {
  return (Array.isArray(files) ? files : []).map(file => ({
    sourceFilePath: normalizeName(file?.sourceFilePath), originalName: normalizeName(file?.originalName),
    attachmentAssetId: normalizeName(file?.attachmentAssetId) || null,
    deviceIdHint: normalizeName(file?.deviceIdHint).toUpperCase() || null,
    keySourceRef: normalizeName(file?.keySourceRef) || null
  })).filter(file => file.sourceFilePath && file.originalName);
}

async function resolveFileOwner(key, hour, number, seriesId, deviceRefId, auditContext) {
  try {
    if (key) {
      const owner = await lookupDeviceByKey(key, hour, auditContext);
      if (owner) {
        if ((number && owner.deviceNumber.toUpperCase() !== number) || (seriesId && owner.seriesId !== seriesId)) return null;
        return owner;
      }
    }
    if (deviceRefId) return deviceResolutionService.resolveById(deviceRefId);
    if (!number) return null;
    if (!seriesId) return null;
    return deviceResolutionService.resolveBySeriesAndNumber(seriesId, number);
  } catch (error) {
    if (['DEVICE_NOT_FOUND', 'DEVICE_AMBIGUOUS', 'DEVICE_KEY_AMBIGUOUS'].includes(error.code)) return null;
    throw error;
  }
}

async function resolveAttachmentUploadPreparation(input = {}) {
  const files = normalizePreparedFiles(input.files);
  const explicitNumber = normalizeName(input.explicitDeviceId).toUpperCase();
  const candidates = [...new Set((input.deviceIdCandidates || []).filter(Boolean))];
  const numberHint = explicitNumber || (candidates.length === 1 ? candidates[0] : null);
  const seriesId = Number(input.explicitSeriesId) || null;
  const deviceRefId = Number(input.explicitDeviceRefId) || null;
  const suppliedKey = normalizeName(input.explicitDecryptKey);
  const invalidKey = suppliedKey && !validateMacAddress(suppliedKey);
  const owners = new Map();
  const scanKeys = new Map();
  let logsMissingDeviceId = 0;
  let logsMissingKey = 0;
  let logsReady = 0;

  for (const file of files) {
    if (explicitNumber && file.deviceIdHint && explicitNumber !== file.deviceIdHint) {
      logsMissingDeviceId++;
      continue;
    }
    file.deviceIdHint ||= numberHint;
    file.keySourceRef ||= input.keySourceRef || null;
    if (!scanKeys.has(file.keySourceRef)) scanKeys.set(file.keySourceRef, await readScanKey(file.keySourceRef));
    const manualKey = suppliedKey || scanKeys.get(file.keySourceRef);
    const date = extractTimeFromFileName(file.originalName);
    const hour = date && floorToHour(date);
    const owner = hour && !invalidKey && await resolveFileOwner(manualKey, hour, file.deviceIdHint, seriesId, deviceRefId, input.auditContext);
    if (!owner) {
      logsMissingDeviceId++;
      continue;
    }
    owners.set(owner.deviceId, owner);
    if (manualKey || await hasKeysAtHours(owner.deviceNumber, owner.deviceId, [hour])) logsReady++;
    else logsMissingKey++;
  }

  const owner = owners.size === 1 && !logsMissingDeviceId ? [...owners.values()][0] : null;
  const resolvedDeviceId = owner?.deviceNumber || (!files.length ? numberHint : null);
  const keyStatus = invalidKey ? 'invalid' : !files.length ? null : logsReady === files.length ? 'valid' : 'missing';
  const missingFields = [];
  if (files.length && !owner) missingFields.push('deviceId');
  if (files.length && (invalidKey || logsMissingKey)) missingFields.push('decryptKey');
  if (owner && !owner.deviceModelId) missingFields.push('deviceModelId');
  if (owner && !owner.seriesId) missingFields.push('seriesId');
  const scanSummary = { logsFound: files.length, logsReady, logsMissingKey, logsMissingDeviceId };
  const nextAction = resolveNextAction({ ...scanSummary, missingFields });
  return {
    summary: buildSummaryMessage({ ...scanSummary, deviceId: resolvedDeviceId, keyStatus, nextAction }), nextAction, scanSummary,
    uploadPreparation: {
      canUpload: files.length > 0 && !missingFields.length, resolvedDeviceId, resolvedDeviceRefId: owner?.deviceId ?? null,
      resolvedDeviceModelId: owner?.deviceModelId ?? null, resolvedSeriesId: owner?.seriesId ?? seriesId,
      resolvedDecryptKeyStatus: keyStatus, keySourceRef: input.keySourceRef || null, missingFields, files
    }
  };
}

module.exports = { normalizePreparedFiles, resolveAttachmentUploadPreparation };
