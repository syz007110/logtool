const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const Log = require('../models/log');

const UPLOAD_DIR = path.resolve(process.env.LOG_UPLOAD_DIR || path.join(__dirname, '../../uploads/logs'));

// Original names and display numbers may repeat across series. The log ID is
// stable on re-upload and on reparse, even for logs with no device reference.
function writeDecryptedLog(logId, content) {
  const id = Number(logId);
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Invalid log ID');
  const dir = path.join(UPLOAD_DIR, 'decrypted');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${id}.txt`);
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    fs.writeFileSync(temp, content, { flag: 'wx', mode: 0o600 });
    fs.renameSync(temp, file);
  } finally {
    fs.rmSync(temp, { force: true });
  }
  return file;
}

// Older rows can still point at the same decrypted file. Check references
// after the row has been deleted or moved to its own new path.
async function removeUnreferencedDecryptedLog(file) {
  if (!file || !fs.existsSync(file)) return false;
  if (await Log.count({ where: { decrypted_path: file } })) return false;
  fs.rmSync(file, { force: true });
  return true;
}

module.exports = { UPLOAD_DIR, writeDecryptedLog, removeUnreferencedDecryptedLog };
