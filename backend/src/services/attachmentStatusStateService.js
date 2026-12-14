const { normalizePreparedFiles, resolveAttachmentUploadPreparation } = require('./attachmentUploadPreparationResolver');

function normalizeName(value) {
  const text = String(value || '').trim();
  return text || '';
}

function parseToolResultContent(content) {
  const raw = String(content || '').trim();
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch (_) {
    return null;
  }
}

function buildToolNameByCallId(messages = []) {
  const map = new Map();
  for (const message of Array.isArray(messages) ? messages : []) {
    if (String(message?.role || '').trim() !== 'assistant') continue;
    const toolCalls = Array.isArray(message?.tool_calls) ? message.tool_calls : [];
    for (const toolCall of toolCalls) {
      const id = normalizeName(toolCall?.id);
      const toolName = normalizeName(toolCall?.function?.name);
      if (id && toolName) {
        map.set(id, toolName);
      }
    }
  }
  return map;
}

function attachmentStatusFromToolResult(toolResult = {}) {
  const data = toolResult?.data && typeof toolResult.data === 'object' ? toolResult.data : null;
  const attachmentStatusData = data?.attachmentStatus && typeof data.attachmentStatus === 'object'
    ? data.attachmentStatus
    : data;
  const uploadPreparation = attachmentStatusData?.uploadPreparation
    && typeof attachmentStatusData.uploadPreparation === 'object'
    ? attachmentStatusData.uploadPreparation
    : null;
  if (String(toolResult?.status || '').trim() !== 'success' || !data || !uploadPreparation) {
    return null;
  }
  // Old tool history could contain the first file's DB key. Never promote it
  // to manual input on replay, or copy it into the next tool result.
  const { resolvedDecryptKey, ...safePreparation } = uploadPreparation;
  return {
    summary: normalizeName(attachmentStatusData.summary || toolResult.text) || null,
    nextAction: normalizeName(attachmentStatusData.nextAction) || 'continue',
    scanSummary: null,
    uploadPreparation: {
      ...safePreparation,
      files: normalizePreparedFiles(uploadPreparation.files)
    }
  };
}

function buildAttachmentStatusSeed(status = null) {
  const uploadPreparation = status?.uploadPreparation && typeof status.uploadPreparation === 'object'
    ? status.uploadPreparation
    : {};
  return {
    files: normalizePreparedFiles(uploadPreparation.files),
    resolvedDeviceId: normalizeName(uploadPreparation.resolvedDeviceId) || '',
    resolvedDeviceRefId: Number.isInteger(Number(uploadPreparation.resolvedDeviceRefId))
      ? Number(uploadPreparation.resolvedDeviceRefId) : null,
    keySourceRef: uploadPreparation.keySourceRef || null
  };
}

function mergePreparedFiles(baseFiles = [], nextFiles = []) {
  const merged = new Map();
  for (const file of [...normalizePreparedFiles(baseFiles), ...normalizePreparedFiles(nextFiles)]) {
    const key = `${file.attachmentAssetId || ''}|${file.sourceFilePath}`;
    merged.set(key, file);
  }
  return Array.from(merged.values());
}

async function mergeAttachmentStatus(baseStatus = null, scannedStatus = null, auditContext) {
  if (!baseStatus) return scannedStatus;
  if (!scannedStatus) return baseStatus;

  const baseSeed = buildAttachmentStatusSeed(baseStatus);
  const nextSeed = buildAttachmentStatusSeed(scannedStatus);
  const mergedFiles = mergePreparedFiles(baseSeed.files, nextSeed.files);
  // Only a standalone context attachment may supply a shared hint to other
  // files. An inferred device/series for one batch does not identify the next.
  const standalone = [baseSeed, nextSeed].filter(seed => !seed.files.length);
  const refs = [...new Set(standalone.map(seed => seed.keySourceRef).filter(Boolean))];
  const deviceRefs = [...new Set([baseSeed, nextSeed].map(seed => seed.resolvedDeviceRefId).filter(Number.isInteger))];

  return resolveAttachmentUploadPreparation({
    files: mergedFiles,
    auditContext,
    keySourceRef: refs.length === 1 ? refs[0] : null,
    deviceIdCandidates: standalone.map(seed => seed.resolvedDeviceId).filter(Boolean),
    explicitDeviceRefId: deviceRefs.length === 1 ? deviceRefs[0] : null
  });
}

function resolveActiveAttachmentStatusFromHistoryMessages(messages = []) {
  const toolNameByCallId = buildToolNameByCallId(messages);
  let activeStatus = null;

  for (const message of Array.isArray(messages) ? messages : []) {
    if (String(message?.role || '').trim() !== 'tool') continue;
    const toolCallId = normalizeName(message?.tool_call_id);
    const toolName = toolNameByCallId.get(toolCallId);
    if (!toolName) continue;
    const toolResult = parseToolResultContent(message?.content);
    if (!toolResult) continue;

    if (toolName === 'attachment_scan') {
      const restored = attachmentStatusFromToolResult(toolResult);
      if (restored) activeStatus = restored;
      continue;
    }

    if (toolName === 'start_log_upload'
      && String(toolResult.status || '').trim() === 'success') {
      if (toolResult?.data?.uploaded === true) {
        activeStatus = null;
        continue;
      }
      const restored = attachmentStatusFromToolResult(toolResult);
      if (restored) activeStatus = restored;
    }
  }

  return activeStatus;
}

module.exports = {
  attachmentStatusFromToolResult,
  mergeAttachmentStatus,
  resolveActiveAttachmentStatusFromHistoryMessages
};
