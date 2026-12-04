const test = require('node:test');
const assert = require('node:assert/strict');
const { groupLogsByEntryTime, parseRawTimestampMs } = require('./surgeryLogContinuity');

function at(text) {
  return parseRawTimestampMs(text);
}

function log(id, hour, deviceId = '4371-17') {
  return { id, device_id: deviceId, file_year: 2026, file_month: 3, file_day: 27, file_hour: hour };
}

test('joins logs whose entry times meet even if file hours skip', () => {
  const logs = [log(1, 19), log(2, 21)];
  const bounds = new Map([
    [1, { firstMs: at('2026-03-27 19:00:36'), lastMs: at('2026-03-27 19:57:16') }],
    [2, { firstMs: at('2026-03-27 19:57:17'), lastMs: at('2026-03-27 21:59:49') }]
  ]);
  const groups = groupLogsByEntryTime(logs, bounds);
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].map((item) => item.id), [1, 2]);
});

test('keeps a quiet gap under thirty minutes in the same segment', () => {
  const logs = [
    { id: 11, device_id: '4371-17', file_year: 2026, file_month: 3, file_day: 2, file_hour: 11 },
    { id: 12, device_id: '4371-17', file_year: 2026, file_month: 3, file_day: 2, file_hour: 12 }
  ];
  const bounds = new Map([
    [11, { firstMs: at('2026-03-02 11:00:00'), lastMs: at('2026-03-02 11:10:00') }],
    [12, { firstMs: at('2026-03-02 11:28:00'), lastMs: at('2026-03-02 11:59:00') }]
  ]);
  assert.equal(groupLogsByEntryTime(logs, bounds).length, 1);
});

test('splits logs when the entry-time gap is longer than thirty minutes', () => {
  const logs = [
    { id: 16, device_id: '4371-17', file_year: 2026, file_month: 3, file_day: 2, file_hour: 16 },
    { id: 18, device_id: '4371-17', file_year: 2026, file_month: 3, file_day: 2, file_hour: 18 }
  ];
  const bounds = new Map([
    [16, { firstMs: at('2026-03-02 16:00:01'), lastMs: at('2026-03-02 16:55:13') }],
    [18, { firstMs: at('2026-03-02 18:08:06'), lastMs: at('2026-03-02 18:59:57') }]
  ]);
  const groups = groupLogsByEntryTime(logs, bounds);
  assert.equal(groups.length, 2);
});

test('joins logs that share the same boundary timestamp', () => {
  const logs = [
    { id: 18, device_id: '4371-17', file_year: 2026, file_month: 8, file_day: 10, file_hour: 18 },
    { id: 20, device_id: '4371-17', file_year: 2026, file_month: 8, file_day: 10, file_hour: 20 }
  ];
  const bounds = new Map([
    [18, { firstMs: at('2026-08-10 17:54:18'), lastMs: at('2026-08-10 18:25:24') }],
    [20, { firstMs: at('2026-08-10 18:25:24'), lastMs: at('2026-08-10 20:52:56') }]
  ]);
  const groups = groupLogsByEntryTime(logs, bounds);
  assert.equal(groups.length, 1);
});

test('splits different devices even when entry times meet', () => {
  const logs = [log(1, 19, '4371-17'), log(2, 19, '4371-18')];
  const bounds = new Map([
    [1, { firstMs: at('2026-03-27 19:00:00'), lastMs: at('2026-03-27 19:30:00') }],
    [2, { firstMs: at('2026-03-27 19:30:01'), lastMs: at('2026-03-27 20:00:00') }]
  ]);
  assert.equal(groupLogsByEntryTime(logs, bounds).length, 2);
});

test('falls back to adjacent file hours when entry bounds are missing', () => {
  const logs = [log(1, 19), log(2, 20), log(3, 22)];
  const groups = groupLogsByEntryTime(logs, new Map());
  assert.equal(groups.length, 2);
  assert.deepEqual(groups[0].map((item) => item.id), [1, 2]);
  assert.deepEqual(groups[1].map((item) => item.id), [3]);
});
