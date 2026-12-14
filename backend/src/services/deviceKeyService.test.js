'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeMacAddress, maskDeviceKeys } = require('../utils/deviceKeyFormat');
const { translatePerLine, selectDecryptKeyByCascade, decryptLogContent } = require('../utils/decryptUtils');
const { assertValidRange, rangesOverlap, logFileHours } = require('./deviceKeyService');
const { resolveWritebackLogTime } = require('../utils/logTimeExtractor');
const { extractMacAddressFromText, extractDeviceIdFromText } = require('./attachmentScanHelper');
const { attachmentStatusFromToolResult } = require('./attachmentStatusStateService');
const { createAgentRequestLogger } = require('../agentization/utils/agentRequestLogger');
const Log = require('../models/log');

test('accepts complete mixed case keys and both separators; invalid and partial keys do not match', () => {
  for (const value of [' AB:cd:ef:AB:cd:EF ', 'ab-cd-EF-ab-Cd-ef', 'AB:cd-ef:ab-cd:ef']) {
    assert.equal(normalizeMacAddress(value), 'AB:CD:EF:AB:CD:EF');
  }
  for (const value of [null, {}, '', 'abcd', 'AB：CD：EF：AB：CD：EF', 'ab:cd:ef:ab:cd:0g', 'ab:cd:ef:ab:cd:ef:00']) {
    assert.equal(normalizeMacAddress(value), '');
  }
});

test('decryption uses the canonical uppercase key for every valid spelling', () => {
  const mixed = 'aB-cd-Ef-ab-Cd-eF';
  const canonical = 'AB:CD:EF:AB:CD:EF';
  const line = 'DT#2024-03-08-10:20:30 94a6e795 45414345 babebca2 45414742 A16D768E';
  for (const key of [mixed, canonical, ` ${canonical.toLowerCase()} `]) {
    const { error_code, param1, param2, param3, param4 } = translatePerLine(line, key);
    assert.deepEqual([error_code, param1, param2, param3, param4], ['100310e', '7', '-32', '1024', '0']);
  }
  assert.deepEqual(selectDecryptKeyByCascade({ content: line, dbKey: canonical, userKey: mixed }), { key: canonical, source: 'db' });
  assert.deepEqual(selectDecryptKeyByCascade({ content: line, userKey: mixed }), { key: canonical, source: 'user' });

  const legacyLine = 'DT#2024-03-08-10:20:30 b486e795 65614365 9a9ebc82 65614762 A16D768E';
  const { error_code, param1, param2, param3, param4 } = translatePerLine(legacyLine, mixed);
  assert.deepEqual([error_code, param1, param2, param3, param4], ['2100110e', '538968103', '-538968128', '538969120', '0']);
});

test('file hours include the start, exclude the end, and ignore a conflicting timestamp inside the file', () => {
  const start = '2024-03-08 09:20:00';
  const end = '2024-03-08 10:00:00';
  const { from, to } = assertValidRange(start, end);
  assert.equal(from.getMinutes(), 0);
  assert.equal(rangesOverlap(from, to, end, null), false);
  assert.equal(rangesOverlap(from, null, end, null), true);
  assert.throws(() => assertValidRange(end, '2024-03-08 10:59:00'), { code: 'INVALID_INPUT' });
  assert.throws(() => assertValidRange('2025-02-29', null), { code: 'INVALID_INPUT' });
  const [hour] = logFileHours(['2024030810_log.medbot', '202403081055_log.medbot']);
  assert.equal(+hour, +to);
  for (const name of ['202403082400_log.medbot', '2024023010_log.medbot', '202403081060_log.medbot', 'missing']) {
    assert.throws(() => logFileHours([name]), { code: 'INVALID_INPUT' });
  }
  assert.equal(+resolveWritebackLogTime({ fileName: '2024030810_log.medbot', entries: [{ timestamp: start }] }), +to);
});

test('scan hints use canonical keys while public records, historical scan results and free-text logs omit keys', () => {
  const key = 'aB-cd-Ef-ab-Cd-eF';
  assert.equal(extractMacAddressFromText(`key: ${key}`), normalizeMacAddress(key));
  assert.equal(extractDeviceIdFromText('4371-007-MMS'), '4371-007-MMS');
  const log = Log.build({ key_id: key, original_name: '2024030810_log.medbot' });
  assert.equal(log.key_id, key);
  assert.equal(Object.hasOwn(log.toJSON(), 'key_id'), false);
  const status = attachmentStatusFromToolResult({ status: 'success', data: { uploadPreparation: { resolvedDecryptKey: key, files: [] } } });
  assert.ok(!JSON.stringify(status).includes(key));
  assert.equal(maskDeviceKeys(`a ${key}, b ${normalizeMacAddress(key)}`), 'a **:**:**:**:**:**, b **:**:**:**:**:**');
});

test('malformed encrypted lines never print the key or the raw timestamp containing it', t => {
  const key = 'aB-cd-Ef-ab-Cd-eF';
  const output = [];
  for (const method of ['log', 'warn', 'error']) {
    t.mock.method(console, method, (...args) => output.push(args.join(' ')));
  }
  assert.throws(() => decryptLogContent(`${key} bad ? ? ? ?`, key), /所有 1 行日志解析都失败了/);
  assert.ok(output.some(line => line.includes('**:**:**:**:**:**')));
  assert.ok(!output.join('\n').includes(key));
});

test('sampled Agent request logs mask text and encoded tool arguments without changing execution input', () => {
  const key = 'aB-cd:Ef-ab:Cd-eF';
  const request = { message: { text: `lookup ${key}` }, rawPayload: { headers: { 'X-Decrypt-Key': key },
    nested: [{ function: { arguments: JSON.stringify({ decryptKey: key }) }, decrypt_case_mask: 71 }] } };
  let logged;
  const logger = createAgentRequestLogger({ env: { AGENT_REQUEST_LOG: 'true' }, logger: { info: (_, entry) => { logged = entry.request; } } });
  logger.log('test', request);
  assert.equal(logged.message.text, 'lookup **:**:**:**:**:**');
  assert.deepEqual(logged.rawPayload.headers, {});
  assert.equal(Object.hasOwn(logged.rawPayload.nested[0], 'decrypt_case_mask'), false);
  assert.ok(!JSON.stringify(logged).includes(key));
  assert.equal(request.rawPayload.headers['X-Decrypt-Key'], key);
});
