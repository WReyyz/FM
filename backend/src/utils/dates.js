'use strict';

const env = require('../config/env');

function jakartaParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: env.tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const map = {};
  for (const p of parts) map[p.type] = p.value;
  return map;
}

function nowStr(date = new Date()) {
  const p = jakartaParts(date);
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}

function todayStr(date = new Date()) {
  const p = jakartaParts(date);
  return `${p.year}-${p.month}-${p.day}`;
}

function currentYear() {
  return jakartaParts(new Date()).year;
}

function parseDateUTC(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || '');
  return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
}

function workdays(startStr, endStr, holidaySet = new Set()) {
  const s = parseDateUTC(startStr);
  const e = parseDateUTC(endStr);
  if (!s || !e || e < s) return null;
  let count = 0;
  for (const d = new Date(s); d <= e; d.setUTCDate(d.getUTCDate() + 1)) {
    const day = d.getUTCDay();
    if (day === 0 || day === 6 || holidaySet.has(d.toISOString().slice(0, 10))) continue;
    count++;
  }
  return count;
}

function addMonths(dateStr, months) {
  const d = parseDateUTC(dateStr);
  const m = Number(months);
  if (!d || !m) return null;
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + m);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.toISOString().slice(0, 10);
}

/**
 * Formats MySQL DATETIME ("YYYY-MM-DD HH:mm:ss") to match Code.gs "YYYY-MM-DD HH:mm" or empty string.
 */
function fmtTs(val) {
  if (!val) return '';
  return String(val).slice(0, 16);
}

module.exports = {
  nowStr,
  todayStr,
  currentYear,
  parseDateUTC,
  workdays,
  addMonths,
  fmtTs,
};
