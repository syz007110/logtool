const fs = require('fs');
const path = require('path');
const OperationLog = require('../models/operation_log');
const { redactKeyMetadata } = require('./deviceKeyFormat');

const LOG_DIR = path.resolve(__dirname, '../../logs');
if (!fs.existsSync(LOG_DIR)) {
  fs.mkdirSync(LOG_DIR);
}

function getLogFilePath(date = new Date()) {
  const d = typeof date === 'string' ? new Date(date) : date;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return path.join(LOG_DIR, `operation-${y}-${m}-${day}.log`);
}

async function logOperation({
  operation,
  description = '',
  user_id = null,
  username = '',
  status = 'success',
  ip = '',
  user_agent = '',
  details = null,
  time = new Date()
}) {
  // Free-form descriptions, filenames and agent errors can also contain a device key.
  const record = redactKeyMetadata({ operation, description, user_id, username, status, ip, user_agent, details, time });
  await OperationLog.create(record);

  // 写入本地文件
  const logFile = getLogFilePath(time);
  const logLine = JSON.stringify(record) + '\n';
  fs.appendFileSync(logFile, logLine, 'utf-8');
}

module.exports = { logOperation, getLogFilePath };
