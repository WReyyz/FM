'use strict';

const { pool } = require('../config/db');
const { TECH, NONT } = require('../config/constants');
const { getSettings } = require('./settings.service');

function scoreEval(row, settings) {
  const grp = (list) => {
    let w = 0;
    let s = 0;
    for (const k of list) {
      const val = row[k];
      const v = Number(val);
      if (val !== '' && val !== null && val !== undefined && v >= 1 && v <= 5) {
        const wk = Number(settings[`w_${k}`]) || 0;
        w += wk;
        s += wk * (v / 5) * 100;
      }
    }
    return w > 0 ? Math.round((s / w) * 10) / 10 : null;
  };

  const T = grp(TECH);
  const N = grp(NONT);
  const gt = Number(settings.bobot_teknis);
  const gn = Number(settings.bobot_nonteknis);

  let tot = null;
  if (T !== null && N !== null) {
    tot = (T * gt + N * gn) / (gt + gn);
  } else {
    tot = T !== null ? T : N;
  }

  return {
    T,
    N,
    tot: tot === null ? null : Math.round(tot * 10) / 10,
  };
}

async function computeVendorPerf(connOrPool = pool) {
  const settings = await getSettings(connOrPool);
  const th = Number(settings.ambang_layak);
  const [[vendors], [evals]] = await Promise.all([
    connOrPool.query('SELECT * FROM vendors ORDER BY nama ASC'),
    connOrPool.query('SELECT * FROM evaluations'),
  ]);

  return vendors.map((v) => {
    const e = evals.filter((x) => x.vendor === v.id);
    const avg = (field, mul = 1) => {
      const vals = e
        .map((x) => x[field])
        .filter((x) => x !== '' && x !== null && x !== undefined)
        .map(Number);
      if (!vals.length) return null;
      const raw = vals.reduce((p, c) => p + c, 0) / vals.length;
      return Math.round(raw * mul * 10) / 10;
    };

    const aspects = {};
    for (const k of [...TECH, ...NONT]) {
      aspects[k] = avg(k, 20);
    }
    const total = avg('skor_total');
    return {
      id: v.id,
      nama: v.nama,
      kategori: v.kategori || '',
      aktif: v.aktif,
      n: e.length,
      teknis: avg('skor_teknis'),
      nonteknis: avg('skor_nonteknis'),
      total,
      aspects,
      status: total === null ? 'BELUM' : total >= th ? 'LAYAK' : 'TIDAK LAYAK',
    };
  });
}

module.exports = { scoreEval, computeVendorPerf };
