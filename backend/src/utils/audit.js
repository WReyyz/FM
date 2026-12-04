'use strict';

const { pool } = require('../config/db');
const { nowStr } = require('./dates');

async function logActivity(connOrPool, user, aksi, modul, ref = '') {
  try {
    const runner = connOrPool || pool;
    await runner.query(
      'INSERT INTO activity_log (ts, `user`, aksi, modul, `ref`) VALUES (?, ?, ?, ?, ?)',
      [nowStr(), user ? user.nama : '-', aksi, modul, String(ref || '')]
    );
  } catch (err) {
    // Audit logging should not crash the primary operation if non-critical
    console.error('Audit log error:', err.message);
  }
}

module.exports = { logActivity };
