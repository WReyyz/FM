'use strict';

const fs = require('fs/promises');
const path = require('path');
const { pool, withTransaction } = require('../config/db');
const env = require('../config/env');
const {
  ENT,
  SECTION,
  PIC_FIELD,
  VERIF_MODS,
  DEFAULTS,
  MASTER_DEF,
  STAGE_W,
  TECH,
  NONT,
} = require('../config/constants');
const { AppError } = require('../utils/errors');
const { makeId } = require('../utils/crypto');
const { nowStr, todayStr, fmtTs, parseDateUTC } = require('../utils/dates');
const { logActivity } = require('../utils/audit');
const { baseRole, can, isSectionMgr, canWork, need, needAdmin } = require('../middlewares/rbac');
const { getSettings } = require('./settings.service');
const { computeVendorPerf } = require('./vendor.service');
const { payReady, lastPrj, insertVerifLog } = require('./entity.service');
const ppcService = require('./ppc.service');

/* ================= ENGINEERING REVISION ================= */
async function newRevision(user, engId) {
  need(user, 'eng', 'write');
  return withTransaction(async (conn) => {
    const [rows] = await conn.query('SELECT * FROM eng_tenders WHERE id = ? LIMIT 1 FOR UPDATE', [engId]);
    if (!rows.length) throw new AppError('Record not found.', 404);
    const r = rows[0];
    if (!canWork(user, 'eng', r)) {
      throw new AppError(
        'You cannot update this item right now: it is assigned to someone else, or it is waiting for manager verification.',
        403
      );
    }

    let nextNo = r.no_tender.replace(/Rev\.(\d+)\s*$/i, (_, x) => `Rev.${Number(x) + 1}`);
    if (nextNo === r.no_tender) nextNo += '/Rev.1';

    const now = nowStr();
    await conn.query('UPDATE eng_tenders SET no_tender = ?, updated_at = ? WHERE id = ?', [
      nextNo,
      now,
      r.id,
    ]);
    await conn.query(
      `INSERT INTO progress_logs (id, modul, ref_id, ppc_id, tanggal, persen, deskripsi, catatan, \`by\`, ts, tahapan)
       VALUES (?, 'eng', ?, ?, ?, ?, ?, '', ?, ?, '')`,
      [
        makeId('prg'),
        r.id,
        r.ppc_id,
        todayStr(),
        Number(r.progress || 0),
        `Tender document revised → ${nextNo}`,
        user.nama,
        now,
      ]
    );
    await logActivity(conn, user, 'revisi', 'eng', r.id);
    return nextNo;
  });
}

/* ================= PROGRESS TRACKING ================= */
async function progressList(user, modul, refId) {
  if (!['eng', 'proc', 'prj', 'ops'].includes(modul)) throw new AppError('Invalid module.', 400);
  need(user, modul, 'read');
  const [rows] = await pool.query(
    'SELECT * FROM progress_logs WHERE modul = ? AND ref_id = ? ORDER BY tanggal DESC, ts DESC',
    [modul, refId]
  );
  return rows.map((r) => ({
    ...r,
    persen: String(r.persen),
    ppc_id: r.ppc_id || '',
    catatan: r.catatan || '',
    tahapan: r.tahapan || '',
    ts: fmtTs(r.ts),
  }));
}

async function progressAdd(user, modul, refId, body) {
  if (!['eng', 'proc', 'prj', 'ops'].includes(modul)) throw new AppError('Invalid module.', 400);
  need(user, modul, 'write');

  return withTransaction(async (conn) => {
    const table = ENT[modul].table;
    const [rows] = await conn.query(`SELECT * FROM \`${table}\` WHERE id = ? LIMIT 1 FOR UPDATE`, [refId]);
    if (!rows.length) throw new AppError('Record not found.', 404);
    const rec = rows[0];

    if (!canWork(user, modul, rec)) {
      throw new AppError(
        'You cannot update this item right now: it is assigned to someone else, or it is waiting for manager verification.',
        403
      );
    }

    const { tanggal, deskripsi, catatan, tahapan } = body || {};
    if (!tanggal || !String(tanggal).trim()) throw new AppError('Required field: tanggal', 400);
    if (!deskripsi || !String(deskripsi).trim()) throw new AppError('Required field: deskripsi', 400);

    const p = Number(body.persen);
    if (isNaN(p) || p < 0 || p > 100) {
      throw new AppError('Progress must be between 0 and 100.', 400);
    }

    const nowT = nowStr();
    await conn.query(
      `INSERT INTO progress_logs (id, modul, ref_id, ppc_id, tanggal, persen, deskripsi, catatan, \`by\`, ts, tahapan)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        makeId('prg'),
        modul,
        rec.id,
        rec.ppc_id || null,
        tanggal,
        p,
        String(deskripsi).trim(),
        String(catatan || ''),
        user.nama,
        nowT,
        String(tahapan || '').slice(0, 80),
      ]
    );

    const stf = !isSectionMgr(user, modul);
    const patch = { progress: p, updated_at: nowT };

    if (['Belum Mulai', 'Persiapan'].includes(rec.status) && p > 0) {
      patch.status = modul === 'eng' ? 'Proses' : modul === 'prj' ? 'Berjalan' : 'Tender Berjalan';
    }
    if (modul === 'eng') {
      if (p >= 100 && rec.status !== 'Hold') patch.status = stf ? 'Review' : 'Selesai';
      else if (p < 100 && rec.status === 'Selesai') {
        const [used] = await conn.query('SELECT id FROM procurements WHERE eng_id = ? LIMIT 1', [rec.id]);
        if (!used.length) patch.status = 'Proses';
      }
    }
    if (modul === 'prj') {
      if (p >= 100 && ['Persiapan', 'Berjalan'].includes(rec.status) && !stf) patch.status = 'Selesai';
      else if (p < 100 && rec.status === 'Selesai' && !rec.tgl_selesai) patch.status = 'Berjalan';
    }
    if (modul === 'ops') {
      if (p >= 100 && rec.status !== 'On hold') {
        if (!stf) {
          patch.status = 'Done';
          if (!rec.tgl_selesai) patch.tgl_selesai = todayStr();
        } else if (rec.status === 'Not started') {
          patch.status = 'In progress';
        }
      } else if (p > 0 && rec.status === 'Not started') {
        patch.status = 'In progress';
      } else if (p < 100 && rec.status === 'Done') {
        patch.status = 'In progress';
        patch.tgl_selesai = null;
      }
    }

    let autoSub = false;
    if (VERIF_MODS[modul]) {
      if (p >= 100 && stf && rec.verif_status !== 'Submitted') {
        patch.verif_status = 'Submitted';
        patch.verif_by = user.nama;
        patch.verif_ts = nowT;
        patch.verif_note = 'Progress reached 100%: submitted automatically for verification';
        autoSub = true;
      } else if (p >= 100 && !stf) {
        patch.verif_status = 'Approved';
        patch.verif_by = user.nama;
        patch.verif_ts = nowT;
      } else if (p < 100 && rec.verif_status && rec.verif_status !== 'Submitted') {
        patch.verif_status = 'Working';
      }
    }

    const keys = Object.keys(patch);
    const setSql = keys.map((k) => `\`${k}\` = ?`).join(', ');
    await conn.query(`UPDATE \`${table}\` SET ${setSql} WHERE id = ?`, [
      ...keys.map((k) => patch[k]),
      rec.id,
    ]);

    if (autoSub) {
      await insertVerifLog(conn, user, modul, rec, 'Submitted', patch.verif_note);
    }
    await logActivity(conn, user, 'progress', modul, rec.id);
    return true;
  });
}

async function progressDelete(user, id) {
  return withTransaction(async (conn) => {
    const [rows] = await conn.query('SELECT * FROM progress_logs WHERE id = ? LIMIT 1 FOR UPDATE', [id]);
    if (!rows.length) throw new AppError('Record not found.', 404);
    const pr = rows[0];

    need(user, pr.modul, 'write');
    const table = ENT[pr.modul].table;
    const [recRows] = await conn.query(`SELECT * FROM \`${table}\` WHERE id = ? LIMIT 1 FOR UPDATE`, [
      pr.ref_id,
    ]);
    if (recRows.length && !canWork(user, pr.modul, recRows[0])) {
      throw new AppError(
        'You cannot update this item right now: it is assigned to someone else, or it is waiting for manager verification.',
        403
      );
    }

    await conn.query('DELETE FROM progress_logs WHERE id = ?', [id]);
    const [rest] = await conn.query(
      'SELECT persen FROM progress_logs WHERE ref_id = ? ORDER BY tanggal DESC, ts DESC LIMIT 1',
      [pr.ref_id]
    );
    const nextPct = rest.length ? Number(rest[0].persen) : 0;
    await conn.query(`UPDATE \`${table}\` SET progress = ? WHERE id = ?`, [nextPct, pr.ref_id]);
    return true;
  });
}

/* ================= VERIFICATION & HANDOVERS ================= */
async function verifyAction(user, modul, refId, body) {
  if (!VERIF_MODS[modul]) throw new AppError('Invalid module.', 400);
  const { action, note: rawNote, to: rawTo } = body || {};
  const note = String(rawNote || '').trim().slice(0, 1000);
  const to = String(rawTo || '');

  return withTransaction(async (conn) => {
    const table = ENT[modul].table;
    const [rows] = await conn.query(`SELECT * FROM \`${table}\` WHERE id = ? LIMIT 1 FOR UPDATE`, [refId]);
    if (!rows.length) throw new AppError('Record not found.', 404);
    const rec = rows[0];

    const mgr = isSectionMgr(user, modul);
    const now = nowStr();
    const patch = { updated_at: now };

    const applyHandover = () => {
      if (!['PPC', 'ENGINEERING', 'PROCUREMENT', 'PROJECT', 'OPERATION'].includes(to) || to === SECTION[modul]) {
        throw new AppError('Choose another section to hand this over to.', 400);
      }
      patch.ho_to = to;
      patch.ho_status = 'Pending';
      patch.ho_by = user.nama;
      patch.ho_ts = now;
      patch.ho_note = note;
    };

    const savePatch = async () => {
      const keys = Object.keys(patch);
      const setSql = keys.map((k) => `\`${k}\` = ?`).join(', ');
      await conn.query(`UPDATE \`${table}\` SET ${setSql} WHERE id = ?`, [
        ...keys.map((k) => patch[k]),
        rec.id,
      ]);
    };

    if (action === 'submit') {
      need(user, modul, 'write');
      if (!canWork(user, modul, rec)) {
        throw new AppError(
          'You cannot submit this item: it is assigned to someone else, or already waiting for verification.',
          403
        );
      }
      if (!['', 'Working', 'Returned'].includes(rec.verif_status || '')) {
        throw new AppError('This item has already been submitted.', 400);
      }
      patch.verif_status = 'Submitted';
      patch.verif_by = user.nama;
      patch.verif_ts = now;
      patch.verif_note = note;
      if (modul === 'eng' && rec.status !== 'Selesai') patch.status = 'Review';
      await savePatch();
      await insertVerifLog(conn, user, modul, rec, 'Submitted', note);
      await logActivity(conn, user, 'verify-submit', modul, rec.id);
      return true;
    }

    if (action === 'ho_accept' || action === 'ho_reject') {
      const dest = rec.ho_to;
      if (!dest || rec.ho_status !== 'Pending') {
        throw new AppError('There is no handover waiting for a decision.', 400);
      }
      if (!(user.role === 'ADMIN' || user.role === `${dest}_MGR`)) {
        throw new AppError('Only the manager of the receiving section can respond to this handover.', 403);
      }
      if (action === 'ho_reject' && !note) {
        throw new AppError('Please give a reason for rejecting this handover.', 400);
      }
      patch.ho_status = action === 'ho_accept' ? 'Accepted' : 'Rejected';
      patch.ho_by = user.nama;
      patch.ho_ts = now;
      patch.ho_note = note;
      await savePatch();
      await insertVerifLog(
        conn,
        user,
        modul,
        rec,
        action === 'ho_accept' ? 'Handover accepted' : 'Handover rejected',
        note,
        dest
      );
      await logActivity(conn, user, `verify-${action}`, modul, rec.id);
      return true;
    }

    if (!mgr) throw new AppError('Only the section manager can do this.', 403);

    if (action === 'return') {
      if (!note) throw new AppError('Please explain what needs to be corrected.', 400);
      patch.verif_status = 'Returned';
      patch.verif_by = user.nama;
      patch.verif_ts = now;
      patch.verif_note = note;
      await savePatch();
      await insertVerifLog(conn, user, modul, rec, 'Returned', note);
      await logActivity(conn, user, 'verify-return', modul, rec.id);
      return true;
    }

    if (action === 'approve') {
      if (modul === 'proc' && !(rec.pemenang && rec.no_po)) {
        throw new AppError('Set the winning vendor and the PO number before approving this tender.', 400);
      }
      patch.verif_status = 'Approved';
      patch.verif_by = user.nama;
      patch.verif_ts = now;
      patch.verif_note = note;

      const full = Number(rec.progress) >= 100;
      if (modul === 'proc') {
        patch.status = 'PO Terbit';
      } else if (full) {
        patch.progress = 100;
        if (modul === 'eng') patch.status = 'Selesai';
        else if (modul === 'ops') {
          patch.status = 'Done';
          if (!rec.tgl_selesai) patch.tgl_selesai = todayStr();
        } else if (modul === 'prj') {
          patch.status = rec.tgl_serah_terima ? 'Serah Terima' : 'Selesai';
          if (!rec.tgl_selesai) patch.tgl_selesai = todayStr();
        }
      } else if (modul === 'eng' && rec.status === 'Review') {
        patch.status = 'Proses';
      }

      if (to) applyHandover();
      await savePatch();
      await insertVerifLog(conn, user, modul, rec, 'Approved', note);
      if (to) await insertVerifLog(conn, user, modul, rec, 'Handover requested', note, to);
      await logActivity(conn, user, 'verify-approve', modul, rec.id);
      return true;
    }

    if (action === 'handover') {
      if (!['', 'Approved'].includes(rec.verif_status || '')) {
        throw new AppError('Approve the submitted work before handing it over.', 400);
      }
      if (rec.ho_status === 'Pending' || rec.ho_status === 'Accepted') {
        throw new AppError('This item is already handed over.', 400);
      }
      applyHandover();
      await savePatch();
      await insertVerifLog(conn, user, modul, rec, 'Handover requested', note, to);
      await logActivity(conn, user, 'verify-handover', modul, rec.id);
      return true;
    }

    throw new AppError('Unknown action.', 400);
  });
}

async function verifList(user, modul, refId) {
  if (!VERIF_MODS[modul]) throw new AppError('Invalid module.', 400);
  if (!can(user, modul, 'read') && !/_MGR$/.test(user.role)) throw new AppError('No access.', 403);
  const [rows] = await pool.query(
    'SELECT * FROM verifications WHERE modul = ? AND ref_id = ? ORDER BY ts DESC',
    [modul, refId]
  );
  return rows.map((r) => ({ ...r, ppc_id: r.ppc_id || '', catatan: r.catatan || '', ts: fmtTs(r.ts) }));
}

async function verifyFor(user) {
  if (user.role !== 'ADMIN' && !/_MGR$/.test(user.role)) return null;
  const adm = user.role === 'ADMIN';
  const sec = baseRole(user.role);
  const out = { submitted: [], handovers: [], rejected: [] };
  const tgt = { eng: 'tgl_finish', prj: 'tgl_target', ops: 'tgl_target', proc: 'tgl_tender' };

  for (const m of Object.keys(VERIF_MODS)) {
    const [rows] = await pool.query(`SELECT * FROM \`${ENT[m].table}\``);
    for (const r of rows) {
      const mine = adm || SECTION[m] === sec;
      const pack = () => ({
        modul: m,
        id: r.id,
        nama: m === 'ops' ? r.judul : r.nama_project,
        pic: r[PIC_FIELD[m]] || '',
        progress: String(r.progress ?? 0),
        status: r.status,
        target: r[tgt[m]] || '',
        verif_status: r.verif_status || '',
        verif_by: r.verif_by || '',
        verif_ts: fmtTs(r.verif_ts),
        verif_note: r.verif_note || '',
        ho_to: r.ho_to || '',
        ho_status: r.ho_status || '',
        ho_by: r.ho_by || '',
        ho_ts: fmtTs(r.ho_ts),
        ho_note: r.ho_note || '',
      });
      if (mine && r.verif_status === 'Submitted') out.submitted.push(pack());
      if (r.ho_status === 'Pending' && (adm || r.ho_to === sec)) out.handovers.push(pack());
      if (mine && r.ho_status === 'Rejected') out.rejected.push(pack());
    }
  }
  return out;
}

async function getInbox(user) {
  const verify = await verifyFor(user);
  if (!verify) throw new AppError('No access.', 403);
  const routing = await ppcService.incomingFor(user);
  return { routing, verify };
}

/* ================= PAYMENTS ================= */
async function payList(user, procId) {
  need(user, 'pay', 'read');
  const [procs] = await pool.query('SELECT * FROM procurements WHERE id = ? LIMIT 1', [procId]);
  if (!procs.length) throw new AppError('Tender record not found.', 404);
  const p = procs[0];

  const [payRows] = await pool.query(
    'SELECT * FROM payments WHERE proc_id = ? ORDER BY `trigger` ASC, created_at ASC',
    [p.id]
  );
  const pj = await lastPrj(pool, p.id);

  const rows = payRows.map((x) => {
    const rd = payReady(x, pj);
    return {
      ...x,
      persen: String(x.persen),
      trigger: String(x.trigger),
      nilai: String(x.nilai),
      tgl_ajuan: x.tgl_ajuan || '',
      tgl_bayar: x.tgl_bayar || '',
      created_at: fmtTs(x.created_at),
      updated_at: fmtTs(x.updated_at),
      siap: rd.ok,
      alasan: rd.why || '',
    };
  });

  return {
    rows,
    progress: pj ? Number(pj.progress) || 0 : 0,
    garansi_akhir: pj && pj.garansi_akhir ? pj.garansi_akhir : '',
    nilai_po: p.nilai_po == null ? '' : String(p.nilai_po),
    pemenang: p.pemenang || '',
    no_po: p.no_po || '',
  };
}

async function payDefault(user, procId) {
  need(user, 'pay', 'write');
  return withTransaction(async (conn) => {
    const [procs] = await conn.query('SELECT * FROM procurements WHERE id = ? LIMIT 1 FOR UPDATE', [procId]);
    if (!procs.length) throw new AppError('Tender record not found.', 404);
    const p = procs[0];
    if (!p.pemenang || !Number(p.nilai_po)) {
      throw new AppError('Set the winning vendor and PO value first.', 400);
    }
    const [existing] = await conn.query('SELECT id FROM payments WHERE proc_id = ? LIMIT 1', [p.id]);
    if (existing.length) throw new AppError('A payment schedule already exists.', 400);

    const settings = await getSettings(conn);
    let rt = Number(settings.retensi_persen);
    if (isNaN(rt) || rt < 0 || rt > 20) rt = 5;

    const plan = [
      ['Down Payment', 20, 0, 'Progress'],
      ['Term 1', 30, 30, 'Progress'],
      ['Term 2', 30, 60, 'Progress'],
    ];
    if (20 - rt > 0) plan.push(['Final Payment', 20 - rt, 100, 'Progress']);
    if (rt > 0) plan.push(['Retention / Warranty', rt, 100, 'Retention']);

    const now = nowStr();
    for (const [termin, persen, trigger, jenis] of plan) {
      const nilai = Math.round((Number(p.nilai_po) * persen) / 100);
      await conn.query(
        `INSERT INTO payments
          (id, ppc_id, proc_id, nama_project, termin, persen, \`trigger\`, nilai, status, tgl_ajuan, tgl_bayar, no_ref, catatan, created_by, created_at, updated_at, jenis)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Belum Dibayar', NULL, NULL, '', '', ?, ?, ?, ?)`,
        [makeId('pay'), p.ppc_id, p.id, p.nama_project, termin, persen, trigger, nilai, user.nama, now, now, jenis]
      );
    }

    await logActivity(conn, user, 'skema-pembayaran', 'pay', p.id);
    return true;
  });
}

/* ================= CHAIN, SEARCH, REPORT, DASHBOARD ================= */
async function loadDataset() {
  const [
    [PPC],
    [ENG],
    [PROC],
    [PRJ],
    [OPS],
    [INSP],
    [OFFERS],
    [EVALS],
    [PROGRESS],
    [Vendors],
  ] = await Promise.all([
    pool.query('SELECT * FROM ppc_requests'),
    pool.query('SELECT * FROM eng_tenders'),
    pool.query('SELECT * FROM procurements'),
    pool.query('SELECT * FROM projects'),
    pool.query('SELECT * FROM operations'),
    pool.query('SELECT * FROM inspections'),
    pool.query('SELECT * FROM offers'),
    pool.query('SELECT * FROM evaluations'),
    pool.query('SELECT * FROM progress_logs'),
    pool.query('SELECT * FROM vendors'),
  ]);
  return { PPC, ENG, PROC, PRJ, OPS, INSP, OFFERS, EVALS, PROGRESS, Vendors };
}

function buildChain(ppc, D) {
  const vn = (id) => {
    const v = D.Vendors.find((x) => x.id === id);
    return v ? v.nama : '';
  };
  return {
    ppc,
    eng: D.ENG.filter((x) => x.ppc_id === ppc.id),
    proc: D.PROC.filter((x) => x.ppc_id === ppc.id).map((p) => ({
      ...p,
      pemenang_nama: vn(p.pemenang),
      offers: D.OFFERS.filter((o) => o.proc_id === p.id).map((o) => ({
        ...o,
        vendor_nama: vn(o.vendor),
      })),
    })),
    prj: D.PRJ.filter((x) => x.ppc_id === ppc.id).map((p) => ({
      ...p,
      vendor_nama: vn(p.vendor),
      evals: D.EVALS.filter((e) => e.prj_id === p.id).map((e) => ({
        tanggal: e.tanggal,
        skor_total: e.skor_total,
        skor_teknis: e.skor_teknis,
        skor_nonteknis: e.skor_nonteknis,
      })),
    })),
    timeline: D.PROGRESS.filter((x) => x.ppc_id === ppc.id)
      .sort((a, b) => `${b.tanggal}${b.ts}`.localeCompare(`${a.tanggal}${a.ts}`))
      .slice(0, 15),
  };
}

async function getChain(ppcId) {
  const D = await loadDataset();
  const p = D.PPC.find((x) => x.id === ppcId);
  if (!p) throw new AppError('Request not found.', 404);
  return buildChain(p, D);
}

async function searchProjects(queryRaw) {
  const q = String(queryRaw || '').trim().toLowerCase();
  const D = await loadDataset();
  const vn = (id) => {
    const v = D.Vendors.find((x) => x.id === id);
    return v ? v.nama : '';
  };

  let list = D.PPC.slice().sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  if (q) {
    const tokens = q.split(/\s+/);
    list = list.filter((p) => {
      const eng = D.ENG.filter((x) => x.ppc_id === p.id);
      const proc = D.PROC.filter((x) => x.ppc_id === p.id);
      const prj = D.PRJ.filter((x) => x.ppc_id === p.id);
      const hay = [
        p.nama_project,
        p.no_dokumen,
        p.no_surat,
        p.dinas,
        p.pic_dinas,
        ...eng.flatMap((e) => [e.nama_project, e.no_tender, e.engineer]),
        ...proc.flatMap((x) => [
          x.no_po,
          x.procurement_pic,
          vn(x.pemenang),
          ...String(x.vendor_diundang || '').split(',').map(vn),
        ]),
        ...prj.flatMap((x) => [x.no_po, x.inspector, vn(x.vendor)]),
      ]
        .join(' ')
        .toLowerCase();
      return tokens.every((t) => hay.includes(t));
    });
  }
  return list.slice(0, 25).map((p) => buildChain(p, D));
}

async function getReport(user, ppcId) {
  const D = await loadDataset();
  const p = D.PPC.find((x) => x.id === ppcId);
  if (!p) throw new AppError('Project not found.', 404);

  const ch = buildChain(p, D);
  const canEv = can(user, 'evals', 'read');
  const canPay = can(user, 'pay', 'read');

  const prog = D.PROGRESS.filter((x) => x.ppc_id === p.id).sort((a, b) =>
    `${a.tanggal}${a.ts}`.localeCompare(`${b.tanggal}${b.ts}`)
  );
  const evals = D.EVALS.filter((x) => x.ppc_id === p.id).map((e) =>
    canEv
      ? e
      : {
          id: e.id,
          prj_id: e.prj_id,
          vendor: e.vendor,
          tanggal: e.tanggal,
          skor_teknis: e.skor_teknis,
          skor_nonteknis: e.skor_nonteknis,
          skor_total: e.skor_total,
        }
  );

  let pay = [];
  if (canPay) {
    const [payRows] = await pool.query(
      'SELECT * FROM payments WHERE ppc_id = ? ORDER BY `trigger` ASC',
      [p.id]
    );
    pay = payRows;
  }

  const [docRows] = await pool.query('SELECT modul FROM documents WHERE ppc_id = ?', [p.id]);
  const docs = {};
  for (const d of docRows) docs[d.modul] = (docs[d.modul] || 0) + 1;

  const vids = new Set();
  for (const pr of ch.proc) {
    String(pr.vendor_diundang || '')
      .split(',')
      .filter(Boolean)
      .forEach((v) => vids.add(v));
    if (pr.pemenang) vids.add(pr.pemenang);
  }
  for (const pj of ch.prj) {
    if (pj.vendor) vids.add(pj.vendor);
  }

  const vp = await computeVendorPerf(pool);
  const vend = vp
    .filter((v) => vids.has(v.id))
    .map((v) => ({
      id: v.id,
      nama: v.nama,
      kategori: v.kategori,
      n: v.n,
      teknis: v.teknis,
      nonteknis: v.nonteknis,
      total: v.total,
      status: v.status,
    }));

  const S = await getSettings(pool);
  return {
    ops: D.OPS.filter((x) => x.ppc_id === p.id),
    insp: D.INSP.filter((x) => x.ppc_id === p.id),
    ppc: ch.ppc,
    eng: ch.eng,
    proc: ch.proc,
    prj: ch.prj,
    progress: prog,
    evals,
    pay,
    docs,
    vend,
    canPay,
    canEv,
    settings: {
      bobot_teknis: S.bobot_teknis,
      bobot_nonteknis: S.bobot_nonteknis,
      ambang_layak: S.ambang_layak,
      app_title: S.app_title,
    },
    by: user.nama,
    at: nowStr().slice(0, 16),
  };
}

async function getDashboard(user) {
  const D = await loadDataset();
  const t = todayStr();
  const cfg = {
    ppc: { tab: 'PPC', tgt: 'tgl_target', done: ['Diteruskan', 'Selesai', 'Dibatalkan'], pic: 'pic_dinas' },
    eng: { tab: 'ENG', tgt: 'tgl_finish', done: ['Selesai'], pic: 'engineer' },
    proc: { tab: 'PROC', tgt: null, done: ['PO Terbit', 'Batal'], pic: 'procurement_pic' },
    prj: { tab: 'PRJ', tgt: 'tgl_target', done: ['Selesai', 'Serah Terima', 'Garansi'], pic: 'inspector' },
    ops: { tab: 'OPS', tgt: 'tgl_target', done: ['Done'], pic: 'pic' },
  };

  const counts = {};
  const late = [];
  const soon = [];

  for (const k of Object.keys(cfg)) {
    const c = cfg[k];
    const rows = D[c.tab];
    const by = {};
    let act = 0;
    let sum = 0;
    for (const r of rows) {
      by[r.status] = (by[r.status] || 0) + 1;
      const isDone = c.done.includes(r.status);
      if (!isDone) {
        act++;
        sum += Number(r.progress) || 0;
      }
      if (!isDone && c.tgt && r[c.tgt] && can(user, k, 'read')) {
        const days = Math.round((parseDateUTC(r[c.tgt]) - parseDateUTC(t)) / 864e5);
        const it = {
          modul: k,
          id: r.id,
          nama: k === 'ops' ? r.judul : r.nama_project,
          target: r[c.tgt],
          status: r.status,
          pic: r[c.pic] || '',
          days,
        };
        if (days < 0) late.push(it);
        else if (days <= 7) soon.push(it);
      }
    }
    counts[k] = {
      total: rows.length,
      aktif: act,
      done: rows.length - act,
      by,
      avg: act ? Math.round(sum / act) : 0,
    };
  }

  late.sort((a, b) => a.days - b.days);
  soon.sort((a, b) => a.days - b.days);

  const [dis] = await pool.query('SELECT * FROM dispositions ORDER BY ts ASC');
  const mine = [];
  const teamMap = {};

  for (const k of Object.keys(PIC_FIELD)) {
    const c = cfg[k];
    for (const r of D[c.tab]) {
      if (c.done.includes(r.status)) continue;
      const pic = r[PIC_FIELD[k]] || '';
      if (pic && pic === user.nama && can(user, k, 'read')) {
        const ds = dis.filter((x) => x.modul === k && x.ref_id === r.id && x.kepada === user.nama).pop();
        mine.push({
          modul: k,
          id: r.id,
          nama: k === 'ops' ? r.judul : r.nama_project,
          target: c.tgt && r[c.tgt] ? r[c.tgt] : '',
          status: r.status,
          progress: String(r.progress ?? 0),
          instruksi: ds ? ds.instruksi || '' : '',
          dari: ds ? ds.dari || '' : '',
          due: ds && ds.due ? ds.due : '',
          verif: r.verif_status || '',
          vnote: r.verif_status === 'Returned' ? r.verif_note || '' : '',
        });
      }
      if (isSectionMgr(user, k)) {
        const key = `${k}|${pic}`;
        if (!teamMap[key]) teamMap[key] = { modul: k, pic, open: 0, sum: 0, late: 0 };
        teamMap[key].open++;
        teamMap[key].sum += Number(r.progress) || 0;
        if (c.tgt && r[c.tgt] && r[c.tgt] < t) teamMap[key].late++;
      }
    }
  }

  const team = Object.values(teamMap).map((x) => ({
    modul: x.modul,
    pic: x.pic,
    open: x.open,
    late: x.late,
    avg: x.open ? Math.round(x.sum / x.open) : 0,
  }));

  let pay = null;
  if (can(user, 'pay', 'read')) {
    const [P] = await pool.query('SELECT * FROM payments');
    const lp = (pid) => D.PRJ.filter((r) => r.proc_id === pid).pop() || null;
    const sumVals = (l) => l.reduce((acc, x) => acc + Number(x.nilai || 0), 0);
    const siap = P.filter((x) => x.status === 'Belum Dibayar' && payReady(x, lp(x.proc_id)).ok);
    const dj = P.filter((x) => x.status === 'Diajukan');
    pay = {
      siap: siap.length,
      nilaiSiap: sumVals(siap),
      diajukan: dj.length,
      nilaiDiajukan: sumVals(dj),
      dibayar: sumVals(P.filter((x) => x.status === 'Dibayar')),
      items: siap.concat(dj).slice(0, 8).map((x) => ({
        proc_id: x.proc_id,
        nama: x.nama_project,
        termin: x.termin,
        nilai: String(x.nilai),
        status: x.status,
      })),
    };
  }

  let insp = null;
  if (can(user, 'insp', 'read')) {
    const open = D.INSP.filter((x) => x.hasil !== 'Conforming' && x.tl_status !== 'Closed').sort((a, b) =>
      String(a.tl_target || '9999').localeCompare(String(b.tl_target || '9999'))
    );
    insp = {
      open: open.length,
      major: open.filter((x) => x.hasil === 'Major findings').length,
      items: open.slice(0, 8).map((x) => ({
        id: x.id,
        ref: x.ref || x.lokasi,
        lokasi: x.lokasi,
        hasil: x.hasil,
        tl_target: x.tl_target || '',
        tl_status: x.tl_status || '',
      })),
    };
  }

  const vp = await computeVendorPerf(pool);
  const rated = vp.filter((v) => v.total !== null).sort((a, b) => b.total - a.total);
  const [inc, ver] = await Promise.all([ppcService.incomingFor(user), verifyFor(user)]);

  return {
    inc,
    ver,
    mine: mine.slice(0, 12),
    team,
    pay,
    insp,
    counts,
    late: late.slice(0, 10),
    soon: soon.slice(0, 10),
    vend: {
      layak: vp.filter((v) => v.status === 'LAYAK').length,
      tidak: vp.filter((v) => v.status === 'TIDAK LAYAK').length,
      belum: vp.filter((v) => v.status === 'BELUM').length,
      top: rated.slice(0, 5).map((v) => ({ id: v.id, nama: v.nama, total: v.total, status: v.status })),
      risk: rated
        .filter((v) => v.status === 'TIDAK LAYAK')
        .slice(-5)
        .map((v) => ({ id: v.id, nama: v.nama, total: v.total, status: v.status })),
    },
  };
}

/* ================= SETTINGS & MASTER SEED ================= */
async function saveSettings(user, values) {
  needAdmin(user);
  const cur = await getSettings(pool);
  const v = { ...cur, ...(values || {}) };
  const sum = (list, pfx) => list.reduce((s, k) => s + (Number(v[pfx + k]) || 0), 0);

  if (Number(v.bobot_teknis) + Number(v.bobot_nonteknis) !== 100) {
    throw new AppError('Technical + non-technical weights must total 100%.', 400);
  }
  if (sum(TECH, 'w_') !== 100) {
    throw new AppError(`Technical aspect weights must total 100% (currently ${sum(TECH, 'w_')}%).`, 400);
  }
  if (sum(NONT, 'w_') !== 100) {
    throw new AppError(`Non-technical aspect weights must total 100% (currently ${sum(NONT, 'w_')}%).`, 400);
  }
  const th = Number(v.ambang_layak);
  if (isNaN(th) || th < 0 || th > 100) {
    throw new AppError('The eligibility threshold must be between 0 and 100.', 400);
  }
  const rt = Number(v.retensi_persen);
  if (isNaN(rt) || rt < 0 || rt > 20) {
    throw new AppError('Default retention must be between 0 and 20%.', 400);
  }
  if (!/^[A-Za-z0-9]{1,8}$/.test(String(v.kode_tender || ''))) {
    throw new AppError('The tender code must be 1–8 letters or digits.', 400);
  }

  await withTransaction(async (conn) => {
    for (const k of Object.keys(DEFAULTS)) {
      if (values && values[k] !== undefined) {
        await conn.query(
          'INSERT INTO settings (`key`, `value`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`)',
          [k, String(values[k])]
        );
      }
    }
    await logActivity(conn, user, 'pengaturan', 'settings', '');
  });

  return true;
}

async function seedMaster(user) {
  needAdmin(user);
  return withTransaction(async (conn) => {
    const [rows] = await conn.query('SELECT * FROM master_options');
    const have = new Set(rows.map((r) => r.kategori));
    let n = 0;

    for (const c of Object.keys(MASTER_DEF)) {
      if (!have.has(c)) {
        for (let i = 0; i < MASTER_DEF[c].length; i++) {
          await conn.query(
            'INSERT INTO master_options (id, kategori, nilai, parent, bobot) VALUES (?, ?, ?, ?, ?)',
            [makeId('mst'), c, MASTER_DEF[c][i], '', STAGE_W[c] ? STAGE_W[c][i] : null]
          );
          n++;
        }
      }
    }

    for (const c of Object.keys(STAGE_W)) {
      const list = rows.filter((r) => r.kategori === c);
      if (
        list.length === MASTER_DEF[c].length &&
        list.every((r, i) => r.bobot === null && r.nilai === MASTER_DEF[c][i])
      ) {
        for (let i = 0; i < list.length; i++) {
          await conn.query('UPDATE master_options SET bobot = ? WHERE id = ?', [
            STAGE_W[c][i],
            list[i].id,
          ]);
          n++;
        }
      }
    }
    return n;
  });
}

/* ================= PURGE (ALL 5 MODULES) ================= */
function purgeCheck(user, modul) {
  if (!['ppc', 'eng', 'proc', 'prj', 'ops'].includes(modul)) {
    throw new AppError('Invalid module.', 400);
  }
  if (user.role !== 'ADMIN') {
    throw new AppError('Only an administrator can delete a project or work order.', 403);
  }
  return modul;
}

async function collectPurgeSet(connOrPool, modul, id) {
  if (modul === 'ppc') {
    const [eng] = await connOrPool.query('SELECT id FROM eng_tenders WHERE ppc_id = ?', [id]);
    const [proc] = await connOrPool.query('SELECT id FROM procurements WHERE ppc_id = ?', [id]);
    const [prj] = await connOrPool.query('SELECT id FROM projects WHERE ppc_id = ?', [id]);
    const [ops] = await connOrPool.query('SELECT id FROM operations WHERE ppc_id = ?', [id]);
    const [insp] = await connOrPool.query('SELECT id FROM inspections WHERE ppc_id = ?', [id]);
    const [offers] = await connOrPool.query('SELECT id FROM offers WHERE ppc_id = ?', [id]);
    const [pay] = await connOrPool.query('SELECT id FROM payments WHERE ppc_id = ?', [id]);
    const [evals] = await connOrPool.query('SELECT id FROM evaluations WHERE ppc_id = ?', [id]);
    return {
      PPC: [id],
      ENG: eng.map((r) => r.id),
      PROC: proc.map((r) => r.id),
      PRJ: prj.map((r) => r.id),
      OPS: ops.map((r) => r.id),
      INSP: insp.map((r) => r.id),
      OFFERS: offers.map((r) => r.id),
      PAY: pay.map((r) => r.id),
      EVALS: evals.map((r) => r.id),
    };
  }
  if (modul === 'eng') {
    const [proc] = await connOrPool.query('SELECT id FROM procurements WHERE eng_id = ?', [id]);
    const procIds = proc.map((r) => r.id);
    const [prjAll] = await connOrPool.query('SELECT id, proc_id, eng_id FROM projects');
    const prjIds = prjAll.filter((r) => r.eng_id === id || procIds.includes(r.proc_id)).map((r) => r.id);
    let offersIds = [];
    let payIds = [];
    let evalIds = [];
    if (procIds.length) {
      const ph = procIds.map(() => '?').join(',');
      const [of] = await connOrPool.query(`SELECT id FROM offers WHERE proc_id IN (${ph})`, procIds);
      const [py] = await connOrPool.query(`SELECT id FROM payments WHERE proc_id IN (${ph})`, procIds);
      offersIds = of.map((r) => r.id);
      payIds = py.map((r) => r.id);
    }
    if (prjIds.length) {
      const ph = prjIds.map(() => '?').join(',');
      const [ev] = await connOrPool.query(`SELECT id FROM evaluations WHERE prj_id IN (${ph})`, prjIds);
      evalIds = ev.map((r) => r.id);
    }
    return { PPC: [], ENG: [id], PROC: procIds, PRJ: prjIds, OPS: [], INSP: [], OFFERS: offersIds, PAY: payIds, EVALS: evalIds };
  }
  if (modul === 'proc') {
    const [prj] = await connOrPool.query('SELECT id FROM projects WHERE proc_id = ?', [id]);
    const [offers] = await connOrPool.query('SELECT id FROM offers WHERE proc_id = ?', [id]);
    const [pay] = await connOrPool.query('SELECT id FROM payments WHERE proc_id = ?', [id]);
    const prjIds = prj.map((r) => r.id);
    let evalIds = [];
    if (prjIds.length) {
      const ph = prjIds.map(() => '?').join(',');
      const [ev] = await connOrPool.query(`SELECT id FROM evaluations WHERE prj_id IN (${ph})`, prjIds);
      evalIds = ev.map((r) => r.id);
    }
    return { PPC: [], ENG: [], PROC: [id], PRJ: prjIds, OPS: [], INSP: [], OFFERS: offers.map((r) => r.id), PAY: pay.map((r) => r.id), EVALS: evalIds };
  }
  if (modul === 'prj') {
    const [evals] = await connOrPool.query('SELECT id FROM evaluations WHERE prj_id = ?', [id]);
    return { PPC: [], ENG: [], PROC: [], PRJ: [id], OPS: [], INSP: [], OFFERS: [], PAY: [], EVALS: evals.map((r) => r.id) };
  }
  // ops
  const [insp] = await connOrPool.query('SELECT id FROM inspections WHERE ops_id = ?', [id]);
  return { PPC: [], ENG: [], PROC: [], PRJ: [], OPS: [id], INSP: insp.map((r) => r.id), OFFERS: [], PAY: [], EVALS: [] };
}

async function purgePreview(user, modul, id) {
  purgeCheck(user, modul);
  const table = ENT[modul].table;
  const [rows] = await pool.query(`SELECT * FROM \`${table}\` WHERE id = ? LIMIT 1`, [id]);
  if (!rows.length) throw new AppError('Record not found.', 404);
  const rec = rows[0];

  const T = await collectPurgeSet(pool, modul, id);
  const allIds = Object.values(T).flat();
  const counts = {};
  for (const [k, v] of Object.entries(T)) {
    if (v.length) counts[k] = v.length;
  }

  if (allIds.length) {
    const ph = allIds.map(() => '?').join(',');
    const [[prog]] = await pool.query(`SELECT COUNT(*) AS cnt FROM progress_logs WHERE ref_id IN (${ph})`, allIds);
    const [[docs]] = await pool.query(`SELECT COUNT(*) AS cnt FROM documents WHERE ref_id IN (${ph})`, allIds);
    counts.progress = Number(prog.cnt || 0);
    counts.docs = Number(docs.cnt || 0);
  } else {
    counts.progress = 0;
    counts.docs = 0;
  }

  return { nama: rec.nama_project || rec.judul || rec.id, counts };
}

async function purgeRecord(user, modul, id) {
  purgeCheck(user, modul);
  const table = ENT[modul].table;

  const filesToDelete = await withTransaction(async (conn) => {
    const [rows] = await conn.query(`SELECT id FROM \`${table}\` WHERE id = ? LIMIT 1 FOR UPDATE`, [id]);
    if (!rows.length) throw new AppError('Record not found.', 404);

    const T = await collectPurgeSet(conn, modul, id);
    const allIds = Object.values(T).flat();
    let docPaths = [];

    if (allIds.length) {
      const ph = allIds.map(() => '?').join(',');
      const [docs] = await conn.query(`SELECT file_path FROM documents WHERE ref_id IN (${ph})`, allIds);
      docPaths = docs.map((d) => d.file_path);
      await conn.query(`DELETE FROM progress_logs WHERE ref_id IN (${ph})`, allIds);
      await conn.query(`DELETE FROM documents WHERE ref_id IN (${ph})`, allIds);
      await conn.query(`DELETE FROM dispositions WHERE ref_id IN (${ph})`, allIds);
      await conn.query(`DELETE FROM verifications WHERE ref_id IN (${ph})`, allIds);
    }
    if (modul === 'ppc') {
      await conn.query('DELETE FROM route_logs WHERE ppc_id = ?', [id]);
    }

    const order = [
      ['evaluations', T.EVALS],
      ['payments', T.PAY],
      ['offers', T.OFFERS],
      ['inspections', T.INSP],
      ['projects', T.PRJ],
      ['procurements', T.PROC],
      ['eng_tenders', T.ENG],
      ['operations', T.OPS],
      ['ppc_requests', T.PPC],
    ];
    for (const [tbl, ids] of order) {
      if (ids.length) {
        const ph = ids.map(() => '?').join(',');
        await conn.query(`DELETE FROM \`${tbl}\` WHERE id IN (${ph})`, ids);
      }
    }

    await logActivity(conn, user, 'hapus-lengkap', modul, id);
    return docPaths;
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
  newRevision,
  progressList,
  progressAdd,
  progressDelete,
  verifyAction,
  verifList,
  verifyFor,
  getInbox,
  payList,
  payDefault,
  getChain,
  searchProjects,
  getReport,
  getDashboard,
  saveSettings,
  seedMaster,
  purgePreview,
  purgeRecord,
};
