const { getClickHouseClient } = require('../config/clickhouse');

/**
 * 相邻日志最后一条与下一条的间隔不超过该值时，视为同一次连续分析。
 * 小时文件在机器仍开机时也会空出十几分钟；缺文件的断档在这批数据里约 70 分钟。
 */
const LOG_ENTRY_CONTINUITY_GAP_MS = 30 * 60 * 1000;

function parseRawTimestampMs(value) {
  const match = String(value || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
  if (!match) return NaN;
  return new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    Number(match[4]),
    Number(match[5]),
    Number(match[6])
  ).getTime();
}

function fileHourStartMs(log) {
  const year = Number(log?.file_year);
  const month = Number(log?.file_month);
  const day = Number(log?.file_day);
  const hour = Number(log?.file_hour);
  if ([year, month, day, hour].every((value) => Number.isFinite(value))) {
    return new Date(year, month - 1, day, hour, 0, 0, 0).getTime();
  }
  return NaN;
}

function boundsOf(log, boundsById) {
  const found = boundsById.get(Number(log?.id));
  if (!found) return null;
  if (!Number.isFinite(found.firstMs) || !Number.isFinite(found.lastMs)) return null;
  return found;
}

function orderKey(log, boundsById) {
  const bounds = boundsOf(log, boundsById);
  if (bounds) return bounds.firstMs;
  const hourMs = fileHourStartMs(log);
  if (Number.isFinite(hourMs)) return hourMs;
  return Number(log?.id) || 0;
}

function isSameContinuousSegment(prev, next, boundsById) {
  if (String(prev?.device_id || '') !== String(next?.device_id || '')) return false;
  const prevBounds = boundsOf(prev, boundsById);
  const nextBounds = boundsOf(next, boundsById);
  if (prevBounds && nextBounds) {
    return nextBounds.firstMs - prevBounds.lastMs <= LOG_ENTRY_CONTINUITY_GAP_MS;
  }
  const prevHour = fileHourStartMs(prev);
  const nextHour = fileHourStartMs(next);
  if (!Number.isFinite(prevHour) || !Number.isFinite(nextHour)) return false;
  const hourMs = 60 * 60 * 1000;
  return nextHour === prevHour || nextHour === prevHour + hourMs;
}

/**
 * 按日志条目的起止时间分组。两边都有条目时间时，间隔不超过 30 分钟算同一段；
 * 缺条目时间时才退回文件小时相邻。
 */
function groupLogsByEntryTime(logs, boundsById = new Map()) {
  const sorted = [...(logs || [])].sort((a, b) => {
    const diff = orderKey(a, boundsById) - orderKey(b, boundsById);
    if (diff !== 0) return diff;
    return Number(a?.id) - Number(b?.id);
  });
  const groups = [];
  let current = [];
  for (const log of sorted) {
    if (current.length === 0 || isSameContinuousSegment(current[current.length - 1], log, boundsById)) {
      current.push(log);
    } else {
      groups.push(current);
      current = [log];
    }
  }
  if (current.length > 0) groups.push(current);
  return groups;
}

async function fetchLogEntryTimeBounds(logIds) {
  const ids = Array.from(new Set(
    (logIds || []).map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0)
  ));
  const bounds = new Map();
  if (ids.length === 0) return bounds;
  const client = getClickHouseClient();
  const chunkSize = 1000;
  for (let offset = 0; offset < ids.length; offset += chunkSize) {
    const chunk = ids.slice(offset, offset + chunkSize);
    const result = await client.query({
      query: `
        SELECT log_id, min(timestamp) AS first_ts, max(timestamp) AS last_ts
        FROM log_entries
        WHERE log_id IN (${chunk.join(',')})
        GROUP BY log_id
      `,
      format: 'JSONEachRow'
    });
    const rows = await result.json();
    for (const row of rows) {
      const firstMs = parseRawTimestampMs(row.first_ts);
      const lastMs = parseRawTimestampMs(row.last_ts);
      if (!Number.isFinite(firstMs) || !Number.isFinite(lastMs)) continue;
      bounds.set(Number(row.log_id), { firstMs, lastMs: Math.max(firstMs, lastMs) });
    }
  }
  return bounds;
}

module.exports = {
  LOG_ENTRY_CONTINUITY_GAP_MS,
  parseRawTimestampMs,
  groupLogsByEntryTime,
  fetchLogEntryTimeBounds
};
