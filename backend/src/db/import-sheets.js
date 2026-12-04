'use strict';

/**
 * Skrip migrasi satu kali dari ekspor JSON Google Sheets (Code.gs) ke MySQL.
 * Format input JSON: objek dengan key sesuai SHEETS di Code.gs:
 * { Users: [...], Master: [...], Vendors: [...], Holidays: [...], Settings: [...],
 *   PPC: [...], ENG: [...], PROC: [...], PRJ: [...], OPS: [...], INSP: [...],
 *   OFFERS: [...], PAY: [...], EVALS: [...], ROUTE: [...], VERIF: [...],
 *   DISPO: [...], PROGRESS: [...], DOCS: [...], LOG: [...] }
 *
 * Pemakaian:
 *   node src/db/import-sheets.js path/to/export.json
 */

const fs = require('fs');
const path = require('path');
const { pool, withTransaction } = require('../config/db');

const SHEET_TABLE_MAP = [
  ['Users', 'users'],
  ['Master', 'master_options'],
  ['Vendors', 'vendors'],
  ['Holidays', 'holidays'],
  ['Settings', 'settings'],
  ['PPC', 'ppc_requests'],
  ['ENG', 'eng_tenders'],
  ['PROC', 'procurements'],
  ['PRJ', 'projects'],
  ['OPS', 'operations'],
  ['INSP', 'inspections'],
  ['OFFERS', 'offers'],
  ['PAY', 'payments'],
  ['EVALS', 'evaluations'],
  ['ROUTE', 'route_logs'],
  ['VERIF', 'verifications'],
  ['DISPO', 'dispositions'],
  ['PROGRESS', 'progress_logs'],
  ['DOCS', 'documents'],
  ['LOG', 'activity_log'],
];

const NULLABLE_DATES = new Set([
  'tgl_masuk', 'tgl_target', 'tgl_start', 'tgl_finish', 'tgl_tender', 'tgl_po',
  'tf_start', 'tf_finish', 'tgl_mulai', 'tgl_selesai', 'tgl_serah_terima',
  'garansi_akhir', 'tanggal', 'tl_target', 'tgl_penawaran', 'tgl_klarifikasi',
  'tgl_ajuan', 'tgl_bayar', 'due', 'created_at', 'updated_at', 'terima_ts',
  'verif_ts', 'ho_ts', 'ts',
]);

const NULLABLE_NUMS = new Set([
  'bobot', 'hari_kerja', 'estimasi_harga', 'nilai_po', 'garansi_bulan', 'nilai',
  'civil', 'mechanical', 'electrical', 'plumbing', 'customize', 'others',
  'administrasi', 'biaya', 'safety', 'komunikasi', 'skor_teknis', 'skor_nonteknis',
  'skor_total',
]);

const NULLABLE_FKS = new Set(['ppc_id', 'eng_id', 'proc_id', 'ops_id', 'pemenang']);

function cleanVal(col, v) {
  if (v === undefined || v === null || v === '') {
    if (NULLABLE_DATES.has(col) || NULLABLE_NUMS.has(col) || NULLABLE_FKS.has(col)) return null;
    if (col === 'progress' || col === 'persen' || col === 'trigger' || col === 'size') return 0;
    return '';
  }
  return v;
}

async function importSheets(filePath) {
  const abs = path.resolve(process.cwd(), filePath);
  const raw = JSON.parse(fs.readFileSync(abs, 'utf8'));

  await withTransaction(async (conn) => {
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');

    for (const [sheetName, tableName] of SHEET_TABLE_MAP) {
      const rows = Array.isArray(raw[sheetName]) ? raw[sheetName] : [];
      if (!rows.length) continue;

      for (const row of rows) {
        const mapped = { ...row };
        if (sheetName === 'DOCS') {
          const ppcFolder = mapped.ppc_id || 'operations';
          mapped.file_path = mapped.file_path || `${ppcFolder}/${mapped.id}_${mapped.nama_file || 'file'}`;
          delete mapped.file_id;
        }
        const cols = Object.keys(mapped).filter((c) => c !== 'id' || tableName !== 'activity_log');
        const colSql = cols.map((c) => `\`${c}\``).join(', ');
        const phSql = cols.map(() => '?').join(', ');
        const updSql = cols
          .filter((c) => c !== 'id' && c !== 'key')
          .map((c) => `\`${c}\` = VALUES(\`${c}\`)`)
          .join(', ');
        const vals = cols.map((c) => cleanVal(c, mapped[c]));

        const sql =
          tableName === 'activity_log'
            ? `INSERT INTO \`${tableName}\` (${colSql}) VALUES (${phSql})`
            : `INSERT INTO \`${tableName}\` (${colSql}) VALUES (${phSql}) ON DUPLICATE KEY UPDATE ${updSql}`;
        await conn.query(sql, vals);
      }
      console.log(`Imported ${rows.length} row(s) from ${sheetName} -> ${tableName}`);
    }

    // Sync number_counters from highest existing PPC & ENG document numbers
    const [ppcRows] = await conn.query('SELECT no_dokumen FROM ppc_requests');
    const [engRows] = await conn.query('SELECT no_tender FROM eng_tenders');
    const maxMap = new Map();
    const scan = (val) => {
      const m = /^(\d+)\/([A-Za-z0-9]+)\/(\d{4})/.exec(String(val || ''));
      if (!m) return;
      const key = `cnt_${m[2]}_${m[3]}`;
      maxMap.set(key, Math.max(maxMap.get(key) || 0, Number(m[1])));
    };
    ppcRows.forEach((r) => scan(r.no_dokumen));
    engRows.forEach((r) => scan(r.no_tender));

    for (const [k, n] of maxMap.entries()) {
      await conn.query(
        'INSERT INTO number_counters (counter_key, last_number) VALUES (?, ?) ON DUPLICATE KEY UPDATE last_number = GREATEST(last_number, VALUES(last_number))',
        [k, n]
      );
    }

    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
  });

  console.log('Google Sheets JSON import completed successfully.');
}

const fileArg = process.argv[2];
if (!fileArg) {
  console.error('Usage: node src/db/import-sheets.js <path-to-export.json>');
  process.exit(1);
}

importSheets(fileArg)
  .then(() => pool.end())
  .catch((err) => {
    console.error('Import failed:', err.message);
    process.exit(1);
  });
