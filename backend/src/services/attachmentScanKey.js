const fs = require('node:fs/promises');
const path = require('node:path');
const { SCAN_WORKSPACE_ROOT } = require('../config/agentScanWorkspace');
const { normalizeMacAddress } = require('../utils/deviceKeyFormat');

// Keep user/systeminfo input with its private, expiring scan workspace. Tool
// history carries only the workspace identifier. DB keys never enter this file.
async function saveScanKey(workspace, value) {
  const key = normalizeMacAddress(value);
  if (!key) return null;
  await fs.writeFile(path.join(workspace, '.upload-key'), key, { flag: 'wx', mode: 0o600 });
  return path.basename(workspace);
}

async function readScanKey(ref) {
  if (!/^scan_\d+_[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(ref || '')) return null;
  try {
    const key = await fs.readFile(path.join(SCAN_WORKSPACE_ROOT, ref, '.upload-key'), 'utf8');
    return normalizeMacAddress(key) || null;
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

module.exports = { saveScanKey, readScanKey };
