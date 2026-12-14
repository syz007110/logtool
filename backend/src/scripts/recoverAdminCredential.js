const { sequelize } = require('../models');
const { defineAssociations } = require('../models/associations');
const { adminCredentialRecoveryService } = require('../services/adminCredentialRecoveryService');

function argument(name) {
  const position = process.argv.indexOf(`--${name}`);
  return position < 0 ? '' : String(process.argv[position + 1] || '').trim();
}

function readPassword() {
  return new Promise((resolve, reject) => {
    if (process.stdin.isTTY) return reject(new Error('Password must be supplied through non-interactive stdin.'));
    let value = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => {
      value += chunk;
      if (value.length > 4096) reject(new Error('Password input is too long.'));
    });
    process.stdin.on('error', reject);
    process.stdin.on('end', () => resolve(value.replace(/\r?\n$/, '')));
  });
}

async function main() {
  if (process.env.AUTH_ADMIN_RECOVERY_ENABLED !== 'true') throw new Error('Set AUTH_ADMIN_RECOVERY_ENABLED=true for this one-time operation.');
  const userIdText = argument('user-id');
  const userId = Number(userIdText);
  const username = argument('username');
  const ticketId = argument('ticket');
  const operatorId = argument('operator');
  const enableLocalLogin = process.argv.includes('--enable-local-login');
  if (!/^[1-9]\d*$/.test(userIdText) || !Number.isSafeInteger(userId) || !username || !ticketId || !operatorId || !process.argv.includes('--password-stdin')) {
    throw new Error('Usage: npm run auth:recover-admin -- --user-id <id> --username <username> --ticket <ticket> --operator <operator> --password-stdin [--enable-local-login]');
  }
  defineAssociations();
  const password = await readPassword();
  const result = await adminCredentialRecoveryService.recover({ userId, username, password, ticketId, operatorId, enableLocalLogin });
  process.stdout.write(`Administrator credential recovered for ${result.username} (id=${result.userId}); ${result.revokedSessionCount} refresh sessions revoked; local login ${result.localLoginEnabledChanged ? 'enabled' : 'unchanged'}.\n`);
}

main().catch((error) => {
  const known = error.code && String(error.code).startsWith('RECOVERY_') || error.code === 'PASSWORD_POLICY_VIOLATION';
  process.stderr.write(known ? `${error.code}: ${error.message}\n` : 'RECOVERY_FAILED: Recovery did not complete. Check restricted server diagnostics.\n');
  process.exitCode = 1;
}).finally(() => sequelize.close());
