'use strict';

const { pool } = require('../config/db');
const { DEFAULTS } = require('../config/constants');

async function getSettings(connOrPool = pool) {
  const out = { ...DEFAULTS };
  const [rows] = await connOrPool.query('SELECT `key`, `value` FROM settings');
  for (const r of rows) out[r.key] = r.value;
  if (out.app_title === 'Monitoring Project') out.app_title = 'Facility Management';
  return out;
}

async function getHolidaySet(connOrPool = pool) {
  const [rows] = await connOrPool.query('SELECT tanggal FROM holidays');
  return new Set(rows.map((r) => r.tanggal).filter(Boolean));
}

module.exports = { getSettings, getHolidaySet };
