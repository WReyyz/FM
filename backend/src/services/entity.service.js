'use strict';

const fs = require('fs/promises');
const path = require('path');
const { pool, withTransaction } = require('../config/db');
const env = require('../config/env');
const {
  ENT,
  ROLES,
  PIC_FIELD,
  VERIF_MODS,
  COMPLETE,
  DOWN,
  MASTER_DEF,
  CHILD,
  CORE_ADMIN_DELETE,
  STATUS,
} = require('../config/constants');
const { AppError } = require('../utils/errors');
const { makeId, createPasswordHash } = require('../utils/crypto');
const { nowStr, todayStr, fmtTs, workdays, addMonths } = require('../utils/dates');
const { nextNo } = require('../utils/numbering');
const { logActivity } = require('../utils/audit');
const { isSectionMgr, need, needAdmin } = require('../middlewares/rbac');
const { getSettings, getHolidaySet } = require('./settings.service');
const { scoreEval, computeVendorPerf } = require('./vendor.service');
const ppcService = require('./ppc.service');

const TABLE_COLS = {
  eng: ['id', 'ppc_id', 'nama_project', 'no_tender', 'engineer', 'tgl_start', 'tgl_finish', 'hari_kerja', 'estimasi_harga', 'deskripsi', 'status', 'progress', 'created_by', 'created_at', 'updated_at', 'verif_status', 'verif_by', 'verif_ts', 'verif_note', 'ho_to', 'ho_status', 'ho_by', 'ho_ts', 'ho_note'],
  proc: ['id', 'ppc_id', 'eng_id', 'nama_project', 'no_tender', 'procurement_pic', 'tgl_tender', 'vendor_diundang', 'ringkasan', 'pemenang', 'nilai_po', 'no_po', 'tgl_po', 'tf_start', 'tf_finish', 'status', 'progress', 'created_by', 'created_at', 'updated_at', 'verif_status', 'verif_by', 'verif_ts', 'verif_note', 'ho_to', 'ho_status', 'ho_by', 'ho_ts', 'ho_note'],
  prj: ['id', 'ppc_id', 'eng_id', 'proc_id', 'nama_project', 'no_po', 'vendor', 'inspector', 'tgl_mulai', 'tgl_target', 'tgl_selesai', 'tgl_serah_terima', 'garansi_bulan', 'garansi_akhir', 'catatan', 'status', 'progress', 'created_by', 'created_at', 'updated_at', 'verif_status', 'verif_by', 'verif_ts', 'verif_note', 'ho_to', 'ho_status', 'ho_by', 'ho_ts', 'ho_note'],
  ops: ['id', 'ppc_id', 'nama_project', 'judul', 'lokasi', 'deskripsi', 'pic', 'tim', 'prioritas', 'tgl_mulai', 'tgl_target', 'tgl_selesai', 'status', 'progress', 'created_by', 'created_at', 'updated_at', 'verif_status', 'verif_by', 'verif_ts', 'verif_note', 'ho_to', 'ho_status', 'ho_by', 'ho_ts', 'ho_note'],
  insp: ['id', 'ops_id', 'ppc_id', 'ref', 'tanggal', 'lokasi', 'inspector', 'hasil', 'temuan', 'rekomendasi', 'tl_target', 'tl_status', 'created_by', 'created_at', 'updated_at'],
  offers: ['id', 'ppc_id', 'proc_id', 'vendor', 'tgl_penawaran', 'tgl_klarifikasi', 'nilai', 'status', 'catatan', 'created_by', 'created_at', 'updated_at'],
  pay: ['id', 'ppc_id', 'proc_id', 'nama_project', 'termin', 'persen', 'trigger', 'nilai', 'status', 'tgl_ajuan', 'tgl_bayar', 'no_ref', 'catatan', 'created_by', 'created_at', 'updated_at', 'jenis'],
  evals: ['id', 'ppc_id', 'prj_id', 'nama_project', 'vendor', 'tanggal', 'civil', 'mechanical', 'electrical', 'plumbing', 'customize', 'others', 'administrasi', 'biaya', 'safety', 'komunikasi', 'skor_teknis', 'skor_nonteknis', 'skor_total', 'catatan', 'created_by', 'created_at', 'updated_at'],
  vendors: ['id', 'nama', 'kategori', 'kontak', 'telp', 'email', 'alamat', 'aktif'],
  users: ['id', 'username', 'nama', 'role', 'salt', 'hash', 'aktif', 'created_at'],
  master: ['id', 'kategori', 'nilai', 'parent', 'bobot'],
  holidays: ['id', 'tanggal', 'keterangan'],
};

const DATE_COLS = new Set([
  'tgl_masuk', 'tgl_target', 'tgl_start', 'tgl_finish', 'tgl_tender', 'tgl_po',
  'tf_start', 'tf_finish', 'tgl_mulai', 'tgl_selesai', 'tgl_serah_terima',
  'garansi_akhir', 'tanggal', 'tl_target', 'tgl_penawaran', 'tgl_klarifikasi',
  'tgl_ajuan', 'tgl_bayar', 'due',
]);

const NULLABLE_NUM_COLS = new Set([
  'hari_kerja', 'estimasi_harga', 'nilai_po', 'garansi_bulan', 'nilai',
  'civil', 'mechanical', 'electrical', 'plumbing', 'customize', 'others',
  'administrasi', 'biaya', 'safety', 'komunikasi',
  'skor_teknis', 'skor_nonteknis', 'skor_total', 'bobot',
]);

const NULLABLE_FK_COLS = new Set([
  'ppc_id', 'eng_id', 'proc_id', 'ops_id', 'pemenang',
]);

const TS_COLS = new Set(['created_at', 'updated_at', 'verif_ts', 'ho_ts', 'terima_ts']);

const SYS_COLS = new Set([
  'id', 'created_by', 'created_at', 'updated_at', 'progress',
  'salt', 'hash', 'verif_status', 'verif_by', 'verif_ts', 'verif_note',
  'ho_to', 'ho_status', 'ho_by', 'ho_ts', 'ho_note',
]);

function accepted(p) {
  return !p.terima_status || p.terima_status === 'Accepted';
}

function titleOf(modul, rec) {
  return modul === 'ops' ? rec.judul : rec.nama_project;
}

function requireFields(obj, keys) {
  for (const k of keys) {
    if (obj[k] === undefined || obj[k] === null || String(obj[k]).trim() === '') {
      throw new AppError(`Required field: ${k.replace(/_/g, ' ')}`, 400);
    }
  }
}

function serializeRow(ent, row) {
  if (!row) return null;
  const out = {};
  const cols = TABLE_COLS[ent] || Object.keys(row);
  for (const c of cols) {
    if (ent === 'users' && (c === 'salt' || c === 'hash')) continue;
    const v = row[c];
    if (v === null || v === undefined) {
      out[c] = '';
    } else if (TS_COLS.has(c)) {
      out[c] = fmtTs(v);
    } else {
      out[c] = typeof v === 'number' ? String(v) : String(v);
    }
  }
  return out;
}

function normalizeForDb(col, val) {
  if (DATE_COLS.has(col) || TS_COLS.has(col) || NULLABLE_FK_COLS.has(col)) {
    return val === '' || val === undefined ? null : val;
  }
  if (NULLABLE_NUM_COLS.has(col)) {
    return val === '' || val === undefined || val === null ? null : Number(val);
  }
  if (col === 'progress' || col === 'persen' || col === 'trigger') {
    return val === '' || val === undefined || val === null ? 0 : Number(val);
  }
  return val === undefined || val === null ? '' : val;
}

async function byId(connOrPool, table, id, forUpdate = false) {
  if (!id) return null;
  const sql = `SELECT * FROM \`${table}\` WHERE id = ? LIMIT 1${forUpdate ? ' FOR UPDATE' : ''}`;
  const [rows] = await connOrPool.query(sql, [id]);
  return rows[0] || null;
}

async function insertRow(conn, table, cols, obj) {
  const colList = cols.map((c) => `\`${c}\``).join(', ');
  const placeholders = cols.map(() => '?').join(', ');
  const values = cols.map((c) => normalizeForDb(c, obj[c]));
  await conn.query(`INSERT INTO \`${table}\` (${colList}) VALUES (${placeholders})`, values);
}

async function updateRow(conn, table, cols, id, obj) {
  const updCols = cols.filter((c) => c !== 'id' && obj[c] !== undefined);
  const setSql = updCols.map((c) => `\`${c}\` = ?`).join(', ');
  const values = updCols.map((c) => normalizeForDb(c, obj[c]));
  values.push(id);
  await conn.query(`UPDATE \`${table}\` SET ${setSql} WHERE id = ?`, values);
}

async function insertVerifLog(conn, user, modul, rec, aksi, note = '', ke = '') {
  await conn.query(
    `INSERT INTO verifications (id, modul, ref_id, ppc_id, judul, dari, kepada, aksi, catatan, ke_bagian, ts)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      makeId('vrf'),
      modul,
      rec.id,
      rec.ppc_id || null,
      titleOf(modul, rec) || '',
      user.nama,
      rec[PIC_FIELD[modul]] || '',
      aksi,
      note || '',
      ke || '',
      nowStr(),
    ]
  );
}

function isRetention(jenis) {
  return jenis === 'Retensi' || jenis === 'Retention';
}

function payReady(r, prj) {
  const prog = prj ? Number(prj.progress) || 0 : 0;
  const tg = Number(r.trigger) || 0;
  if (prog < tg) {
    return { ok: false, why: `Waiting for progress ${tg}% (now ${prog}%)` };
  }
  if (isRetention(r.jenis)) {
    if (prog < 100) {
      return { ok: false, why: `Waiting for progress 100% (now ${prog}%)` };
    }
    const g = prj && prj.garansi_akhir;
    if (g && todayStr() < g) {
      return { ok: false, why: `Waiting for the warranty to end on ${g}` };
    }
  }
  return { ok: true, why: '' };
}

async function lastPrj(connOrPool, procId) {
  const [rows] = await connOrPool.query(
    'SELECT * FROM projects WHERE proc_id = ? ORDER BY created_at DESC LIMIT 1',
    [procId]
  );
  return rows[0] || null;
}

const HOOK = {
  async eng(conn, u, r, o) {
    requireFields(r, ['ppc_id', 'engineer', 'tgl_start', 'tgl_finish']);
    const p = await byId(conn, 'ppc_requests', r.ppc_id);
    if (!p) throw new AppError('PPC request not found.', 400);
    if (!['Engineering', 'Customize'].includes(p.tujuan)) {
      throw new AppError('This PPC request is not destined for Engineering/Customize.', 400);
    }
    if ((!o || o.ppc_id !== r.ppc_id) && !accepted(p)) {
      throw new AppError(
        'Engineering has not accepted this request yet. The Engineering manager must accept it first.',
        400
      );
    }
    if (r.tgl_finish < r.tgl_start) {
      throw new AppError('The finish date cannot be before the start date.', 400);
    }
    r.nama_project = p.nama_project;

    const settings = await getSettings(conn);
    if (!r.no_tender) {
      let n = '';
      let tries = 0;
      do {
        n = await nextNo(conn, settings.kode_tender, true, true);
        tries++;
        const [dup] = await conn.query('SELECT id FROM eng_tenders WHERE no_tender = ? LIMIT 1', [n]);
        if (!dup.length) break;
      } while (tries < 50);
      r.no_tender = n;
    }
    const [dupNo] = await conn.query(
      'SELECT id FROM eng_tenders WHERE no_tender = ? AND id <> ? LIMIT 1',
      [r.no_tender, r.id || '']
    );
    if (dupNo.length) throw new AppError('This tender document number is already in use.', 400);

    const hol = await getHolidaySet(conn);
    r.hari_kerja = workdays(r.tgl_start, r.tgl_finish, hol);
    r.status = r.status || 'Belum Mulai';
    if (!STATUS.eng.includes(r.status)) throw new AppError('Invalid status value.', 400);
    r.progress = r.progress || '0';

    if (r.status === 'Selesai' && Number(r.progress) < 100) {
      r.progress = '100';
      if (o) {
        await conn.query(
          `INSERT INTO progress_logs (id, modul, ref_id, ppc_id, tanggal, persen, deskripsi, catatan, \`by\`, ts, tahapan)
           VALUES (?, 'eng', ?, ?, ?, 100, 'Status changed to Completed', '', ?, ?, '')`,
          [makeId('prg'), r.id, r.ppc_id, todayStr(), u.nama, nowStr()]
        );
      }
    }

    if (!o && p.status === 'Baru') {
      await conn.query(
        "UPDATE ppc_requests SET status = 'Diteruskan', updated_at = ? WHERE id = ?",
        [nowStr(), p.id]
      );
    }
  },

  async proc(conn, u, r, o) {
    requireFields(r, ['procurement_pic', 'tgl_tender', 'vendor_diundang']);
    if (r.eng_id) {
      const e = await byId(conn, 'eng_tenders', r.eng_id);
      if (!e) throw new AppError('Engineering tender document not found.', 400);
      if (e.ho_to === 'PROCUREMENT' && e.ho_status !== 'Accepted' && (!o || o.eng_id !== r.eng_id)) {
        throw new AppError(
          'Procurement has not accepted the handover of this tender document yet. The Procurement manager must accept it in the Manager Inbox.',
          400
        );
      }
      if (!o && e.status !== 'Selesai') {
        throw new AppError('The Engineering tender document is not Completed yet.', 400);
      }
      r.ppc_id = e.ppc_id;
      r.nama_project = e.nama_project;
      r.no_tender = e.no_tender;
    } else {
      requireFields(r, ['ppc_id']);
      const pp = await byId(conn, 'ppc_requests', r.ppc_id);
      if (!pp) throw new AppError('PPC request not found.', 400);
      if (pp.tujuan !== 'Procurement') {
        throw new AppError(
          'This PPC request is not forwarded to Procurement. Choose a completed Engineering tender document instead.',
          400
        );
      }
      if ((!o || o.ppc_id !== r.ppc_id) && !accepted(pp)) {
        throw new AppError(
          'Procurement has not accepted this request yet. The Procurement manager must accept it first.',
          400
        );
      }
      r.eng_id = '';
      r.nama_project = pp.nama_project;
      r.no_tender = `Direct · ${pp.no_dokumen}`;
      if (!o && pp.status === 'Baru') {
        await conn.query(
          "UPDATE ppc_requests SET status = 'Diteruskan', updated_at = ? WHERE id = ?",
          [nowStr(), pp.id]
        );
      }
    }

    const ids = String(r.vendor_diundang || '').split(',').filter(Boolean);
    const oldIds = o ? String(o.vendor_diundang || '').split(',').filter(Boolean) : [];
    const perf = await computeVendorPerf(conn);
    const [vendors] = await conn.query('SELECT id, nama FROM vendors');

    for (const vid of ids) {
      const v = vendors.find((x) => x.id === vid);
      if (!v) throw new AppError('Unknown vendor.', 400);
      const pf = perf.find((x) => x.id === vid);
      if (u.role !== 'ADMIN' && !oldIds.includes(vid) && pf && pf.status === 'TIDAK LAYAK') {
        throw new AppError(
          `Vendor "${v.nama}" is rated Not Eligible based on past reviews. Please contact an administrator for an exception.`,
          400
        );
      }
    }

    if (r.pemenang && !ids.includes(r.pemenang)) {
      throw new AppError('The winner must be one of the invited vendors.', 400);
    }
    if (r.pemenang) {
      requireFields(r, ['nilai_po', 'no_po']);
      if (r.status !== 'Batal') r.status = 'PO Terbit';
    }
    r.status = r.status || 'Persiapan';
    if (!STATUS.proc.includes(r.status)) throw new AppError('Invalid status value.', 400);
    r.progress = r.progress || '0';

    if (o && String(o.nilai_po ?? '') !== String(r.nilai_po ?? '')) {
      const [unpaid] = await conn.query(
        "SELECT id, persen FROM payments WHERE proc_id = ? AND status <> 'Dibayar'",
        [r.id]
      );
      for (const py of unpaid) {
        const nextNilai = Math.round((Number(r.nilai_po || 0) * Number(py.persen)) / 100);
        await conn.query('UPDATE payments SET nilai = ? WHERE id = ?', [nextNilai, py.id]);
      }
    }
  },

  async prj(conn, u, r, o) {
    requireFields(r, ['inspector']);
    if (r.proc_id) {
      const p = await byId(conn, 'procurements', r.proc_id);
      if (!p) throw new AppError('Procurement record not found.', 400);
      if (p.ho_to === 'PROJECT' && p.ho_status !== 'Accepted' && (!o || o.proc_id !== r.proc_id)) {
        throw new AppError(
          'Project has not accepted the handover of this PO yet. The Project manager must accept it in the Manager Inbox.',
          400
        );
      }
      if (!p.pemenang) throw new AppError('This procurement has no winner/PO yet.', 400);
      r.ppc_id = p.ppc_id;
      r.eng_id = p.eng_id || '';
      r.nama_project = p.nama_project;
      r.no_po = p.no_po;
      r.vendor = p.pemenang;
    } else {
      requireFields(r, ['ppc_id', 'vendor']);
      const pp = await byId(conn, 'ppc_requests', r.ppc_id);
      if (!pp) throw new AppError('PPC request not found.', 400);
      if (pp.tujuan !== 'Project') {
        throw new AppError('This PPC request is not forwarded to Project. Choose a PO from Procurement instead.', 400);
      }
      if ((!o || o.ppc_id !== r.ppc_id) && !accepted(pp)) {
        throw new AppError('Project has not accepted this request yet. The Project manager must accept it first.', 400);
      }
      const v = await byId(conn, 'vendors', r.vendor);
      if (!v) throw new AppError('Unknown vendor.', 400);
      r.eng_id = '';
      r.proc_id = '';
      r.nama_project = pp.nama_project;
      if (!o && pp.status === 'Baru') {
        await conn.query(
          "UPDATE ppc_requests SET status = 'Diteruskan', updated_at = ? WHERE id = ?",
          [nowStr(), pp.id]
        );
      }
    }

    if (r.tgl_target && r.tgl_mulai && r.tgl_target < r.tgl_mulai) {
      throw new AppError('The target date cannot be before the start date.', 400);
    }
    r.garansi_akhir =
      r.tgl_serah_terima && r.garansi_bulan ? addMonths(r.tgl_serah_terima, r.garansi_bulan) || '' : '';
    r.status = r.status || 'Persiapan';
    if (!STATUS.prj.includes(r.status)) throw new AppError('Invalid status value.', 400);
    r.progress = r.progress || '0';

    if (r.tgl_serah_terima && !['Serah Terima', 'Garansi'].includes(r.status)) {
      r.status = 'Serah Terima';
    } else if (r.tgl_selesai && ['Persiapan', 'Berjalan'].includes(r.status)) {
      r.status = 'Selesai';
    }
    if (r.tgl_selesai) r.progress = '100';
  },

  async pay(conn, u, r) {
    r.jenis = isRetention(r.jenis) ? 'Retention' : 'Progress';
    if (r.jenis === 'Retention') r.trigger = '100';
    requireFields(r, ['proc_id', 'termin', 'persen', 'trigger']);

    const p = await byId(conn, 'procurements', r.proc_id);
    if (!p) throw new AppError('Tender record not found.', 400);
    if (!p.pemenang || !Number(p.nilai_po)) {
      throw new AppError('Set the winning vendor and PO value first.', 400);
    }

    const pc = Number(r.persen);
    const tg = Number(r.trigger);
    if (isNaN(pc) || pc <= 0 || pc > 100) {
      throw new AppError('The term percentage must be above 0 and at most 100.', 400);
    }
    if (isNaN(tg) || tg < 0 || tg > 100) {
      throw new AppError('Required progress must be between 0 and 100.', 400);
    }

    const [existingPays] = await conn.query(
      'SELECT id, persen FROM payments WHERE proc_id = ? AND id <> ?',
      [r.proc_id, r.id || '']
    );
    const others = existingPays.reduce((t, x) => t + Number(x.persen), 0);
    if (others + pc > 100.0001) {
      throw new AppError(`Total term percentage would exceed 100% (already used: ${others}%).`, 400);
    }

    r.persen = String(pc);
    r.trigger = String(tg);
    r.ppc_id = p.ppc_id;
    r.nama_project = p.nama_project;
    r.nilai = String(Math.round((Number(p.nilai_po) * pc) / 100));
    r.status = r.status || 'Belum Dibayar';
    if (!STATUS.pay.includes(r.status)) throw new AppError('Invalid status value.', 400);

    if (r.status !== 'Belum Dibayar' && u.role !== 'ADMIN') {
      const prj = await lastPrj(conn, r.proc_id);
      const rd = payReady(r, prj);
      if (!rd.ok) throw new AppError(`This term cannot be requested or paid yet. ${rd.why}.`, 400);
    }
    if (r.status === 'Diajukan' && !r.tgl_ajuan) r.tgl_ajuan = todayStr();
    if (r.status === 'Dibayar') {
      if (!r.tgl_bayar) throw new AppError('Enter the paid date.', 400);
      if (!r.tgl_ajuan) r.tgl_ajuan = r.tgl_bayar;
    }
    if (r.status === 'Belum Dibayar') r.tgl_bayar = '';
  },

  async ops(conn, u, r, o) {
    requireFields(r, ['judul', 'pic', 'tgl_target']);
    if (r.ppc_id) {
      const p = await byId(conn, 'ppc_requests', r.ppc_id);
      if (!p) throw new AppError('PPC request not found.', 400);
      if (!['Operations', 'Operasional'].includes(p.tujuan)) {
        throw new AppError('This PPC request is not destined for Operations.', 400);
      }
      if ((!o || o.ppc_id !== r.ppc_id) && !accepted(p)) {
        throw new AppError(
          'Operations has not accepted this request yet. The Operation manager must accept it first.',
          400
        );
      }
      r.nama_project = p.nama_project;
      if (!o && p.status === 'Baru') {
        await conn.query(
          "UPDATE ppc_requests SET status = 'Diteruskan', updated_at = ? WHERE id = ?",
          [nowStr(), p.id]
        );
      }
    } else {
      r.nama_project = '';
    }

    if (r.tgl_mulai && r.tgl_target < r.tgl_mulai) {
      throw new AppError('The target date cannot be before the start date.', 400);
    }
    r.prioritas = ['Low', 'Medium', 'High'].includes(r.prioritas) ? r.prioritas : 'Medium';
    r.status = r.status || 'Not started';
    if (!STATUS.ops.includes(r.status)) throw new AppError('Invalid status value.', 400);
    r.progress = r.progress || '0';

    if (r.status === 'Done') {
      if (Number(r.progress) < 100) {
        r.progress = '100';
        if (o) {
          await conn.query(
            `INSERT INTO progress_logs (id, modul, ref_id, ppc_id, tanggal, persen, deskripsi, catatan, \`by\`, ts, tahapan)
             VALUES (?, 'ops', ?, ?, ?, 100, 'Status changed to Completed', '', ?, ?, '')`,
            [makeId('prg'), r.id, r.ppc_id || null, todayStr(), u.nama, nowStr()]
          );
        }
      }
      if (!r.tgl_selesai) r.tgl_selesai = todayStr();
    }
  },

  async insp(conn, u, r) {
    requireFields(r, ['tanggal', 'lokasi', 'inspector', 'hasil']);
    if (!['Conforming', 'Minor findings', 'Major findings'].includes(r.hasil)) {
      throw new AppError('Invalid inspection result.', 400);
    }
    r.ops_id = r.ops_id || '';
    r.ppc_id = '';
    r.ref = '';
    if (r.ops_id) {
      const t = await byId(conn, 'operations', r.ops_id);
      if (!t) throw new AppError('Work order not found.', 400);
      r.ppc_id = t.ppc_id || '';
      r.ref = t.judul;
    }
    if (r.hasil !== 'Conforming' && !String(r.temuan || '').trim()) {
      throw new AppError('Describe the findings for this inspection result.', 400);
    }
    r.tl_status = r.hasil === 'Conforming' ? '' : (r.tl_status || 'Open');
    if (r.hasil === 'Conforming') r.tl_target = '';
  },

  async offers(conn, u, r, o) {
    requireFields(r, ['proc_id', 'vendor']);
    const p = await byId(conn, 'procurements', r.proc_id);
    if (!p) throw new AppError('Procurement record not found.', 400);
    if (!String(p.vendor_diundang || '').split(',').includes(r.vendor)) {
      throw new AppError('This vendor is not on the invitation list for this tender.', 400);
    }
    if (!o) {
      const [dup] = await conn.query(
        'SELECT id FROM offers WHERE proc_id = ? AND vendor = ? LIMIT 1',
        [r.proc_id, r.vendor]
      );
      if (dup.length) {
        throw new AppError('A bid from this vendor is already recorded. Edit the existing one.', 400);
      }
    }
    r.ppc_id = p.ppc_id;
    r.status = r.status || 'Menawar';
    if (!STATUS.offers.includes(r.status)) throw new AppError('Invalid status value.', 400);
  },

  async evals(conn, u, r) {
    requireFields(r, ['prj_id', 'tanggal']);
    const p = await byId(conn, 'projects', r.prj_id);
    if (!p) throw new AppError('Project not found.', 400);
    r.ppc_id = p.ppc_id;
    r.nama_project = p.nama_project;
    r.vendor = p.vendor;

    const settings = await getSettings(conn);
    const sc = scoreEval(r, settings);
    if (sc.tot === null) throw new AppError('Rate at least one aspect.', 400);
    r.skor_teknis = sc.T === null ? '' : sc.T;
    r.skor_nonteknis = sc.N === null ? '' : sc.N;
    r.skor_total = sc.tot;
  },

  async vendors(conn, u, r) {
    requireFields(r, ['nama']);
    r.aktif = r.aktif === 'N' ? 'N' : 'Y';
    const [dup] = await conn.query(
      'SELECT id FROM vendors WHERE LOWER(nama) = LOWER(?) AND id <> ? LIMIT 1',
      [r.nama, r.id || '']
    );
    if (dup.length) throw new AppError('A vendor with this name already exists.', 400);
  },

  async users(conn, u, r, o) {
    requireFields(r, ['username', 'nama', 'role']);
    r.username = String(r.username).trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,30}$/.test(r.username)) {
      throw new AppError(
        'Username must be 3–30 characters: letters, numbers, dot, dash or underscore.',
        400
      );
    }
    if (!ROLES.includes(r.role)) throw new AppError('Invalid role.', 400);
    const [dup] = await conn.query(
      'SELECT id FROM users WHERE username = ? AND id <> ? LIMIT 1',
      [r.username, r.id || '']
    );
    if (dup.length) throw new AppError('This username is already taken.', 400);

    r.aktif = r.aktif === 'N' ? 'N' : 'Y';
    if (o && o.id === u.id && (r.role !== o.role || r.aktif !== 'Y')) {
      throw new AppError('You cannot change your own role or status.', 400);
    }
    if (!o && (!r.__pw || r.__pw.length < 6)) {
      throw new AppError('Password must be at least 6 characters.', 400);
    }
    if (r.__pw) {
      if (r.__pw.length < 6) throw new AppError('Password must be at least 6 characters.', 400);
      const creds = createPasswordHash(r.__pw);
      r.salt = creds.salt;
      r.hash = creds.hash;
    }
    delete r.__pw;
  },

  async master(conn, u, r) {
    requireFields(r, ['kategori', 'nilai']);
    r.kategori = String(r.kategori).replace(/\s+/g, ' ').trim().slice(0, 40);
    r.nilai = String(r.nilai).trim();

    const [allMaster] = await conn.query('SELECT id, kategori, nilai, parent FROM master_options');
    const known = [...Object.keys(MASTER_DEF), 'Dinas', 'PIC', ...allMaster.map((x) => x.kategori)];
    const hit = known.find((c) => c.toLowerCase() === r.kategori.toLowerCase());
    if (hit) r.kategori = hit;

    if (r.kategori === 'PIC') requireFields(r, ['parent']);
    else r.parent = '';

    if (/^Tahapan/.test(r.kategori) && r.bobot !== '' && r.bobot !== null && r.bobot !== undefined) {
      const b = Number(r.bobot);
      if (isNaN(b) || b <= 0 || b > 100) {
        throw new AppError('Weight must be above 0 and at most 100.', 400);
      }
      r.bobot = String(b);
    } else {
      r.bobot = '';
    }

    const dup = allMaster.some(
      (x) =>
        x.kategori === r.kategori &&
        x.nilai.toLowerCase() === r.nilai.toLowerCase() &&
        (x.parent || '') === (r.parent || '') &&
        x.id !== r.id
    );
    if (dup) throw new AppError('The same entry already exists in this category.', 400);
  },

  async holidays(conn, u, r) {
    requireFields(r, ['tanggal']);
    const [dup] = await conn.query(
      'SELECT id FROM holidays WHERE tanggal = ? AND id <> ? LIMIT 1',
      [r.tanggal, r.id || '']
    );
    if (dup.length) throw new AppError('This holiday date already exists.', 400);
  },
};

async function listEntity(user, ent, filter = {}) {
  if (!ENT[ent]) throw new AppError('Unknown entity.', 404);
  if (ent === 'ppc') return ppcService.listPpc(user, filter);

  need(user, ent, 'read');
  const table = ENT[ent].table;
  const cols = new Set(TABLE_COLS[ent] || []);
  const where = [];
  const params = [];

  for (const [col, val] of Object.entries(filter || {})) {
    if (!cols.has(col) || col === 'salt' || col === 'hash') {
      throw new AppError(`Invalid filter field: ${col}`, 400);
    }
    where.push(`\`${col}\` = ?`);
    params.push(val);
  }

  const orderCol = cols.has('created_at') ? 'created_at' : cols.has('tanggal') ? 'tanggal' : 'id';
  const [rows] = await pool.query(
    `SELECT * FROM \`${table}\`${where.length ? ' WHERE ' + where.join(' AND ') : ''} ORDER BY \`${orderCol}\` ASC`,
    params
  );
  return rows.map((r) => serializeRow(ent, r));
}

async function saveEntity(user, ent, data = {}, explicitId = null) {
  if (!ENT[ent]) throw new AppError('Unknown entity.', 404);
  if (ent === 'ppc') return ppcService.savePpc(user, data, explicitId);

  need(user, ent, 'write');
  const table = ENT[ent].table;
  const cols = TABLE_COLS[ent];
  const targetId = explicitId || data.id || null;

  return withTransaction(async (conn) => {
    let old = null;
    if (targetId) {
      old = await byId(conn, table, targetId, true);
      if (!old) throw new AppError('Record not found.', 404);
    }

    const row = old ? { ...old } : {};
    for (const c of cols) {
      if (!SYS_COLS.has(c) && data[c] !== undefined) {
        row[c] = typeof data[c] === 'string' ? data[c].trim() : data[c];
      }
    }

    if (PIC_FIELD[ent] && !isSectionMgr(user, ent)) {
      const pf = PIC_FIELD[ent];
      if (old) {
        if (VERIF_MODS[ent] && old.verif_status === 'Submitted') {
          throw new AppError('This item is waiting for manager verification and cannot be edited.', 403);
        }
        if (old[pf] && old[pf] !== user.nama) {
          throw new AppError('Only the assigned PIC or a manager can edit this record.', 403);
        }
        row[pf] = old[pf] || user.nama;
      } else {
        row[pf] = user.nama;
      }
    }

    if (ent === 'users') {
      row.__pw = data.password ? String(data.password) : '';
    }

    await HOOK[ent](conn, user, row, old);

    let autoLog = false;
    const now = nowStr();
    if (VERIF_MODS[ent]) {
      if (!old) row.verif_status = row.verif_status || 'Working';
      const doneNow = COMPLETE[ent].includes(row.status) && !(old && old.status === row.status);
      if (!isSectionMgr(user, ent) && doneNow) {
        row.status = DOWN[ent];
        row.verif_status = 'Submitted';
        row.verif_by = user.nama;
        row.verif_ts = now;
        row.verif_note = 'Submitted automatically: completion needs manager approval';
        autoLog = true;
      } else if (isSectionMgr(user, ent) && doneNow) {
        row.verif_status = 'Approved';
        row.verif_by = user.nama;
        row.verif_ts = now;
      }
    }

    if (!old) {
      const idPrefix = ent === 'vendors' ? 'vnd' : ent === 'users' ? 'usr' : ent === 'master' ? 'mst' : ent === 'holidays' ? 'hol' : ent;
      row.id = makeId(idPrefix);
      if (cols.includes('created_by')) row.created_by = user.nama;
      if (cols.includes('created_at')) row.created_at = now;
      if (cols.includes('updated_at')) row.updated_at = now;
      await insertRow(conn, table, cols, row);
    } else {
      if (cols.includes('updated_at')) row.updated_at = now;
      await updateRow(conn, table, cols, row.id, row);
    }

    await logActivity(conn, user, old ? 'ubah' : 'tambah', ent, row.id);

    if (autoLog) {
      await insertVerifLog(conn, user, ent, row, 'Submitted', row.verif_note);
    }

    if (
      PIC_FIELD[ent] &&
      row[PIC_FIELD[ent]] &&
      (!old || old[PIC_FIELD[ent]] !== row[PIC_FIELD[ent]]) &&
      isSectionMgr(user, ent)
    ) {
      await conn.query(
        `INSERT INTO dispositions (id, modul, ref_id, ppc_id, judul, dari, kepada, instruksi, due, ts)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)`,
        [
          makeId('dsp'),
          ent,
          row.id,
          row.ppc_id || null,
          titleOf(ent, row) || '',
          user.nama,
          row[PIC_FIELD[ent]],
          'Assigned from the record form',
          now,
        ]
      );
    }

    return serializeRow(ent, row);
  });
}

async function removeEntity(user, ent, id) {
  if (!ENT[ent]) throw new AppError('Unknown entity.', 404);
  if (ent === 'ppc') return ppcService.removePpc(user, id);

  if (CORE_ADMIN_DELETE.includes(ent)) needAdmin(user);
  else need(user, ent, 'write');

  if (ent === 'vendors') {
    throw new AppError(
      'Vendors cannot be deleted so that review history is preserved. Set the status to Inactive instead.',
      400
    );
  }

  const table = ENT[ent].table;
  const filesToDelete = await withTransaction(async (conn) => {
    const rec = await byId(conn, table, id, true);
    if (!rec) throw new AppError('Record not found.', 404);
    if (ent === 'users' && rec.id === user.id) {
      throw new AppError('You cannot delete your own account.', 400);
    }

    for (const [childTable, fkCol, sheetLabel] of CHILD[ent] || []) {
      const [deps] = await conn.query(
        `SELECT id FROM \`${childTable}\` WHERE \`${fkCol}\` = ? LIMIT 1`,
        [rec.id]
      );
      if (deps.length) {
        throw new AppError(
          `There is still dependent data in ${sheetLabel}. Delete the dependent records first.`,
          400
        );
      }
    }

    const [docs] = await conn.query('SELECT file_path FROM documents WHERE ref_id = ?', [rec.id]);
    await conn.query('DELETE FROM progress_logs WHERE ref_id = ?', [rec.id]);
    await conn.query('DELETE FROM documents WHERE ref_id = ?', [rec.id]);
    await conn.query('DELETE FROM dispositions WHERE ref_id = ?', [rec.id]);
    await conn.query('DELETE FROM verifications WHERE ref_id = ?', [rec.id]);
    await conn.query(`DELETE FROM \`${table}\` WHERE id = ?`, [rec.id]);

    await logActivity(conn, user, 'hapus', ent, rec.id);
    return docs.map((d) => d.file_path);
  });

  for (const relPath of filesToDelete) {
    if (!relPath) continue;
    const absPath = path.resolve(env.storageDir, relPath);
    if (absPath.startsWith(path.resolve(env.storageDir))) {
      await fs.unlink(absPath).catch(() => {});
    }
  }
  return true;
}

module.exports = {
  listEntity,
  saveEntity,
  removeEntity,
  payReady,
  lastPrj,
  insertVerifLog,
  isRetention,
};
