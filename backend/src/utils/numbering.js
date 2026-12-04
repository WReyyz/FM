'use strict';

const { currentYear } = require('./dates');

/**
 * Format: 001/KODE/TAHUN[/Rev.0] — atomic counter per code per year.
 * Must be called inside a transaction when commit=true.
 */
async function nextNo(connOrPool, code, withRev = false, commit = true) {
  const year = currentYear();
  const key = `cnt_${code}_${year}`;

  if (!commit) {
    const [rows] = await connOrPool.query(
      'SELECT last_number FROM number_counters WHERE counter_key = ?',
      [key]
    );
    const n = (rows[0] ? Number(rows[0].last_number) : 0) + 1;
    return `${String(n).padStart(3, '0')}/${code}/${year}${withRev ? '/Rev.0' : ''}`;
  }

  const [rows] = await connOrPool.query(
    'SELECT last_number FROM number_counters WHERE counter_key = ? FOR UPDATE',
    [key]
  );

  let n;
  if (!rows.length) {
    n = 1;
    await connOrPool.query(
      'INSERT INTO number_counters (counter_key, last_number) VALUES (?, ?)',
      [key, n]
    );
  } else {
    n = Number(rows[0].last_number) + 1;
    await connOrPool.query(
      'UPDATE number_counters SET last_number = ? WHERE counter_key = ?',
      [n, key]
    );
  }

  return `${String(n).padStart(3, '0')}/${code}/${year}${withRev ? '/Rev.0' : ''}`;
}

module.exports = { nextNo };
