'use strict';

const fs = require('fs/promises');
const path = require('path');
const { pool, withTransaction } = require('../config/db');
const env = require('../config/env');
const {
  FORWARD_TO,
  DEST_SECTION,
  CHILD,
  SECTION,
  PIC_FIELD,
  STATUS,
} = require('../config/constants');
const { AppError } = require('../utils/errors');
const { makeId } = require('../utils/crypto');
const { nowStr, fmtTs } = require('../utils/dates');
const { nextNo } = require('../utils/numbering');
const { logActivity } = require('../utils/audit');
const { baseRole, can, isSectionMgr, need, needAdmin } = require('../middlewares/rbac');

const PPC_FILTERABLE_COLS = new Set([
  'id',
  'no_dokumen',
  'nama_project',
  'no_surat',
  'dinas',
  'pic_dinas',
  'tgl_masuk',
  'tgl_target',
  'tujuan',
  'status',
  'pic_internal',
  'terima_status',
  'created_by',
]);

const PPC_WRITABLE_COLS = [
  'nama_project',
  'no_surat',
  'dinas',
  'pic_dinas',
  'tgl_masuk',
  'tgl_target',
  'deskripsi',
  'tujuan',
  'status',
  'pic_internal',
];

function serializePpc(row) {
  if (!row) return null;
  return {
    id: row.id,
    no_dokumen: row.no_dokumen,
    nama_project: row.nama_project,
    no_surat: row.no_surat || '',
    dinas: row.dinas,
    pic_dinas: row.pic_dinas || '',
    tgl_masuk: row.tgl_masuk || '',
    tgl_target: row.tgl_target || '',
    deskripsi: row.deskripsi || '',
    tujuan: row.tujuan,
    status: row.status,
    created_by: row.created_by,
    created_at: fmtTs(row.created_at),
    updated_at: fmtTs(row.updated_at),
    pic_internal: row.pic_internal || '',
    terima_status: row.terima_status || '',
    terima_oleh: row.terima_oleh || '',
    terima_ts: fmtTs(row.terima_ts),
    terima_catatan: row.terima_catatan || '',
  };
}

function serializeRoute(row) {
  return {
    id: row.id,
    ppc_id: row.ppc_id,
    judul: row.judul,
    dari: row.dari,
    dari_role: row.dari_role,
    tujuan: row.tujuan,
    aksi: row.aksi,
    catatan: row.catatan || '',
    ts: fmtTs(row.ts),
  };
}

function serializeDispo(row) {
  return {
    id: row.id,
    modul: row.modul,
    ref_id: row.ref_id,
    ppc_id: row.ppc_id || '',
    judul: row.judul,
    dari: row.dari,
    kepada: row.kepada,
    instruksi: row.instruksi || '',
    due: row.due || '',
    ts: fmtTs(row.ts),
  };
}

function requireFields(obj, keys) {
  for (const k of keys) {
    if (obj[k] === undefined || obj[k] === null || String(obj[k]).trim() === '') {
      throw new AppError(`Required field: ${k.replace(/_/g, ' ')}`, 400);
    }
  }
}

async function insertRouteLog(conn, user, ppcRow, aksi, note = '') {
  await conn.query(
    `INSERT INTO route_logs (id, ppc_id, judul, dari, dari_role, tujuan, aksi, catatan, ts)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      makeId('rt'),
      ppcRow.id,
      ppcRow.nama_project,
      user.nama,
      user.role,
      ppcRow.tujuan,
      aksi,
      note || '',
      nowStr(),
    ]
  );
}

async function listPpc(user, filter = {}) {
  need(user, 'ppc', 'read');
  const where = [];
  const params = [];

  for (const [col, val] of Object.entries(filter || {})) {
    if (!PPC_FILTERABLE_COLS.has(col)) {
      throw new AppError(`Invalid filter field: ${col}`, 400);
    }
    where.push(`\`${col}\` = ?`);
    params.push(val);
  }

  const sql = `SELECT * FROM ppc_requests${where.length ? ' WHERE ' + where.join(' AND ') : ''} ORDER BY created_at ASC`;
  const [rows] = await pool.query(sql, params);
  return rows.map(serializePpc);
}

async function getPpcById(user, id) {
  need(user, 'ppc', 'read');
  const [rows] = await pool.query('SELECT * FROM ppc_requests WHERE id = ? LIMIT 1', [id]);
  if (!rows.length) throw new AppError('Record not found.', 404);
  return serializePpc(rows[0]);
}

/**
 * Replicates H.save + HOOK.ppc + auto routeLog + auto DISPO from Code.gs.
 */
async function savePpc(user, data = {}, explicitId = null) {
  need(user, 'ppc', 'write');
  const targetId = explicitId || data.id || null;

  return withTransaction(async (conn) => {
    let old = null;
    if (targetId) {
      const [rows] = await conn.query('SELECT * FROM ppc_requests WHERE id = ? LIMIT 1 FOR UPDATE', [targetId]);
      if (!rows.length) throw new AppError('Record not found.', 404);
      old = rows[0];
    }

    const row = old ? { ...old } : {};
    for (const col of PPC_WRITABLE_COLS) {
      if (data[col] !== undefined) {
        row[col] = typeof data[col] === 'string' ? data[col].trim() : data[col];
      }
    }

    // Aturan PIC: staf tidak boleh mengganti PIC; hanya manager yang mendisposisikan
    if (!isSectionMgr(user, 'ppc')) {
      if (old) {
        if (old.pic_internal && old.pic_internal !== user.nama) {
          throw new AppError('Only the assigned PIC or a manager can edit this record.', 403);
        }
        row.pic_internal = old.pic_internal || user.nama;
      } else {
        row.pic_internal = user.nama;
      }
    }

    // HOOK.ppc
    requireFields(row, ['nama_project', 'dinas', 'tgl_masuk', 'tujuan']);
    if (row.tgl_target && row.tgl_target < row.tgl_masuk) {
      throw new AppError('The target date cannot be before the incoming letter date.', 400);
    }

    if (!old) {
      row.no_dokumen = await nextNo(conn, 'PPC', false, true);
    }
    row.status = row.status || 'Baru';
    if (!STATUS.ppc.includes(row.status)) {
      throw new AppError('Invalid status value.', 400);
    }

    if (!FORWARD_TO.includes(row.tujuan) && !(old && old.tujuan === row.tujuan)) {
      throw new AppError('Choose a valid "Forward to" destination.', 400);
    }
    if (old && old.tujuan !== row.tujuan && !isSectionMgr(user, 'ppc')) {
      throw new AppError(
        'Only the PPC manager can change "Forward to". Ask your manager to re-forward this request.',
        403
      );
    }

    const now = nowStr();
    if (!old || old.tujuan !== row.tujuan) {
      if (DEST_SECTION[row.tujuan]) {
        row.terima_status = 'Pending';
        row.terima_oleh = '';
        row.terima_ts = null;
        row.terima_catatan = '';
      } else {
        row.terima_status = 'Accepted';
        row.terima_oleh = user.nama;
        row.terima_ts = now;
        row.terima_catatan = 'No acceptance needed (handled outside these modules)';
      }
    }

    if (!old) {
      row.id = makeId('ppc');
      row.created_by = user.nama;
      row.created_at = now;
      row.updated_at = now;

      await conn.query(
        `INSERT INTO ppc_requests
          (id, no_dokumen, nama_project, no_surat, dinas, pic_dinas, tgl_masuk, tgl_target,
           deskripsi, tujuan, status, created_by, created_at, updated_at, pic_internal,
           terima_status, terima_oleh, terima_ts, terima_catatan)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          row.id,
          row.no_dokumen,
          row.nama_project,
          row.no_surat || '',
          row.dinas,
          row.pic_dinas || '',
          row.tgl_masuk,
          row.tgl_target || null,
          row.deskripsi || '',
          row.tujuan,
          row.status,
          row.created_by,
          row.created_at,
          row.updated_at,
          row.pic_internal || '',
          row.terima_status,
          row.terima_oleh || '',
          row.terima_ts || null,
          row.terima_catatan || '',
        ]
      );
    } else {
      row.updated_at = now;
      await conn.query(
        `UPDATE ppc_requests SET
          nama_project = ?, no_surat = ?, dinas = ?, pic_dinas = ?, tgl_masuk = ?, tgl_target = ?,
          deskripsi = ?, tujuan = ?, status = ?, updated_at = ?, pic_internal = ?,
          terima_status = ?, terima_oleh = ?, terima_ts = ?, terima_catatan = ?
         WHERE id = ?`,
        [
          row.nama_project,
          row.no_surat || '',
          row.dinas,
          row.pic_dinas || '',
          row.tgl_masuk,
          row.tgl_target || null,
          row.deskripsi || '',
          row.tujuan,
          row.status,
          row.updated_at,
          row.pic_internal || '',
          row.terima_status,
          row.terima_oleh || '',
          row.terima_ts || null,
          row.terima_catatan || '',
          row.id,
        ]
      );
    }

    await logActivity(conn, user, old ? 'ubah' : 'tambah', 'ppc', row.id);

    if (!old || old.tujuan !== row.tujuan) {
      await insertRouteLog(conn, user, row, old ? 'Re-forwarded' : 'Forwarded', '');
    }

    if (
      row.pic_internal &&
      (!old || old.pic_internal !== row.pic_internal) &&
      isSectionMgr(user, 'ppc')
    ) {
      await conn.query(
        `INSERT INTO dispositions (id, modul, ref_id, ppc_id, judul, dari, kepada, instruksi, due, ts)
         VALUES (?, 'ppc', ?, ?, ?, ?, ?, ?, NULL, ?)`,
        [
          makeId('dsp'),
          row.id,
          row.id,
          row.nama_project,
          user.nama,
          row.pic_internal,
          'Assigned from the record form',
          now,
        ]
      );
    }

    return serializePpc(row);
  });
}

async function removeFilesSafely(filePaths) {
  for (const relPath of filePaths) {
    if (!relPath) continue;
    const absPath = path.resolve(env.storageDir, relPath);
    if (!absPath.startsWith(path.resolve(env.storageDir))) continue;
    try {
      await fs.unlink(absPath);
    } catch (_) {
      // ignore missing file on disk
    }
  }
}

async function removePpc(user, id) {
  needAdmin(user);

  const filesToDelete = await withTransaction(async (conn) => {
    const [rows] = await conn.query('SELECT id FROM ppc_requests WHERE id = ? LIMIT 1 FOR UPDATE', [id]);
    if (!rows.length) throw new AppError('Record not found.', 404);

    for (const [table, fkCol, sheetLabel] of CHILD.ppc) {
      const [deps] = await conn.query(`SELECT id FROM \`${table}\` WHERE \`${fkCol}\` = ? LIMIT 1`, [id]);
      if (deps.length) {
        throw new AppError(
          `There is still dependent data in ${sheetLabel}. Delete the dependent records first.`,
          400
        );
      }
    }

    const [docs] = await conn.query("SELECT file_path FROM documents WHERE modul = 'ppc' AND ref_id = ?", [id]);
    await conn.query("DELETE FROM documents WHERE modul = 'ppc' AND ref_id = ?", [id]);
    await conn.query("DELETE FROM dispositions WHERE modul = 'ppc' AND ref_id = ?", [id]);
    await conn.query('DELETE FROM route_logs WHERE ppc_id = ?', [id]);
    await conn.query('DELETE FROM ppc_requests WHERE id = ?', [id]);

    await logActivity(conn, user, 'hapus', 'ppc', id);
    return docs.map((d) => d.file_path);
  });

  await removeFilesSafely(filesToDelete);
  return true;
}

async function collectPpcPurgeSet(conn, ppcId) {
  const [eng] = await conn.query('SELECT id FROM eng_tenders WHERE ppc_id = ?', [ppcId]);
  const [proc] = await conn.query('SELECT id FROM procurements WHERE ppc_id = ?', [ppcId]);
  const [prj] = await conn.query('SELECT id FROM projects WHERE ppc_id = ?', [ppcId]);
  const [ops] = await conn.query('SELECT id FROM operations WHERE ppc_id = ?', [ppcId]);
  const [insp] = await conn.query('SELECT id FROM inspections WHERE ppc_id = ?', [ppcId]);
  const [offers] = await conn.query('SELECT id FROM offers WHERE ppc_id = ?', [ppcId]);
  const [pay] = await conn.query('SELECT id FROM payments WHERE ppc_id = ?', [ppcId]);
  const [evals] = await conn.query('SELECT id FROM evaluations WHERE ppc_id = ?', [ppcId]);

  const T = {
    PPC: [ppcId],
    ENG: eng.map((r) => r.id),
    PROC: proc.map((r) => r.id),
    PRJ: prj.map((r) => r.id),
    OPS: ops.map((r) => r.id),
    INSP: insp.map((r) => r.id),
    OFFERS: offers.map((r) => r.id),
    PAY: pay.map((r) => r.id),
    EVALS: evals.map((r) => r.id),
  };
  const allIds = Object.values(T).flat();
  return { T, allIds };
}

async function purgePpcPreview(user, id) {
  needAdmin(user);
  const [rows] = await pool.query('SELECT id, nama_project FROM ppc_requests WHERE id = ? LIMIT 1', [id]);
  if (!rows.length) throw new AppError('Record not found.', 404);

  const { T, allIds } = await collectPpcPurgeSet(pool, id);
  const counts = {};
  for (const [key, list] of Object.entries(T)) {
    if (list.length) counts[key] = list.length;
  }

  const placeholders = allIds.map(() => '?').join(',');
  const [[progCount]] = await pool.query(
    `SELECT COUNT(*) AS cnt FROM progress_logs WHERE ref_id IN (${placeholders})`,
    allIds
  );
  const [[docCount]] = await pool.query(
    `SELECT COUNT(*) AS cnt FROM documents WHERE ref_id IN (${placeholders})`,
    allIds
  );
  counts.progress = Number(progCount.cnt || 0);
  counts.docs = Number(docCount.cnt || 0);

  return { nama: rows[0].nama_project || id, counts };
}

async function purgePpc(user, id) {
  needAdmin(user);

  const filesToDelete = await withTransaction(async (conn) => {
    const [rows] = await conn.query('SELECT id FROM ppc_requests WHERE id = ? LIMIT 1 FOR UPDATE', [id]);
    if (!rows.length) throw new AppError('Record not found.', 404);

    const { T, allIds } = await collectPpcPurgeSet(conn, id);
    const placeholders = allIds.map(() => '?').join(',');

    const [docs] = await conn.query(
      `SELECT file_path FROM documents WHERE ref_id IN (${placeholders})`,
      allIds
    );
    await conn.query(`DELETE FROM progress_logs WHERE ref_id IN (${placeholders})`, allIds);
    await conn.query(`DELETE FROM documents WHERE ref_id IN (${placeholders})`, allIds);
    await conn.query(`DELETE FROM dispositions WHERE ref_id IN (${placeholders})`, allIds);
    await conn.query(`DELETE FROM verifications WHERE ref_id IN (${placeholders})`, allIds);
    await conn.query('DELETE FROM route_logs WHERE ppc_id = ?', [id]);

    const deleteOrder = [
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
    for (const [table, ids] of deleteOrder) {
      if (ids.length) {
        const ph = ids.map(() => '?').join(',');
        await conn.query(`DELETE FROM \`${table}\` WHERE id IN (${ph})`, ids);
      }
    }

    await logActivity(conn, user, 'hapus-lengkap', 'ppc', id);
    return docs.map((d) => d.file_path);
  });

  await removeFilesSafely(filesToDelete);
  return true;
}

/**
 * Replicates H.route (accept / reject / forward) from Code.gs.
 */
async function routePpc(user, ppcId, { action, tujuan, note }) {
  return withTransaction(async (conn) => {
    const [rows] = await conn.query('SELECT * FROM ppc_requests WHERE id = ? LIMIT 1 FOR UPDATE', [ppcId]);
    if (!rows.length) throw new AppError('Request not found.', 404);
    const p = rows[0];

    const cleanNote = String(note || '').trim().slice(0, 1000);
    const sec = DEST_SECTION[p.tujuan];
    const isDest = Boolean(sec) && (user.role === 'ADMIN' || user.role === `${sec}_MGR`);
    const isPpc = user.role === 'ADMIN' || user.role === 'PPC_MGR';
    const now = nowStr();

    if (action === 'accept' || action === 'reject') {
      if (!isDest) {
        throw new AppError('Only the manager of the receiving section can respond to this request.', 403);
      }
      if (p.terima_status !== 'Pending') {
        throw new AppError('This request is not waiting for a decision.', 400);
      }
      if (action === 'reject' && !cleanNote) {
        throw new AppError('Please give a reason for rejecting this request.', 400);
      }

      const nextStatus = action === 'accept' && p.status === 'Baru' ? 'Diteruskan' : p.status;
      const terimaStatus = action === 'accept' ? 'Accepted' : 'Rejected';
      await conn.query(
        `UPDATE ppc_requests SET terima_status = ?, terima_oleh = ?, terima_ts = ?, terima_catatan = ?, status = ?, updated_at = ? WHERE id = ?`,
        [terimaStatus, user.nama, now, cleanNote, nextStatus, now, p.id]
      );

      const updated = { ...p, status: nextStatus, terima_status: terimaStatus };
      await insertRouteLog(conn, user, updated, terimaStatus, cleanNote);
      await logActivity(conn, user, `routing-${action}`, 'ppc', p.id);
      return true;
    }

    if (action === 'forward') {
      const to = String(tujuan || '');
      if (!FORWARD_TO.includes(to)) {
        throw new AppError('Choose where to forward this request.', 400);
      }
      if (to === p.tujuan) {
        throw new AppError(`This request is already forwarded to ${to}.`, 400);
      }
      if (!(isPpc || isDest)) {
        throw new AppError(
          'Only the PPC manager or the current receiving manager can forward this request.',
          403
        );
      }

      const needsAccept = Boolean(DEST_SECTION[to]);
      const terimaStatus = needsAccept ? 'Pending' : 'Accepted';
      const terimaOleh = needsAccept ? '' : user.nama;
      const terimaTs = needsAccept ? null : now;
      const terimaNote = needsAccept ? '' : 'No acceptance needed (handled outside these modules)';

      await conn.query(
        `UPDATE ppc_requests SET tujuan = ?, terima_status = ?, terima_oleh = ?, terima_ts = ?, terima_catatan = ?, updated_at = ? WHERE id = ?`,
        [to, terimaStatus, terimaOleh, terimaTs, terimaNote, now, p.id]
      );

      const updated = { ...p, tujuan: to, terima_status: terimaStatus };
      await insertRouteLog(conn, user, updated, isDest && !isPpc ? 'Redirected' : 'Re-forwarded', cleanNote);
      await logActivity(conn, user, 'routing-forward', 'ppc', p.id);
      return true;
    }

    throw new AppError('Unknown action.', 400);
  });
}

async function routeHistory(user, ppcId) {
  if (!can(user, 'ppc', 'read') && !/_MGR$/.test(user.role)) {
    throw new AppError('No access.', 403);
  }
  const [rows] = await pool.query(
    'SELECT * FROM route_logs WHERE ppc_id = ? ORDER BY ts DESC',
    [ppcId]
  );
  return rows.map(serializeRoute);
}

async function incomingFor(user) {
  if (user.role !== 'ADMIN' && !/_MGR$/.test(user.role)) {
    return null;
  }

  const [ppcRows] = await pool.query('SELECT * FROM ppc_requests');
  const [routeRows] = await pool.query(
    "SELECT * FROM route_logs WHERE aksi IN ('Forwarded', 'Re-forwarded', 'Redirected') ORDER BY ts ASC"
  );

  const lastFwdByPpc = new Map();
  for (const r of routeRows) {
    lastFwdByPpc.set(r.ppc_id, r);
  }

  const sec = baseRole(user.role);
  const adm = user.role === 'ADMIN';
  const secOf = (p) => DEST_SECTION[p.tujuan] || '';

  const pack = (p) => {
    const f = lastFwdByPpc.get(p.id) || {};
    return {
      id: p.id,
      no: p.no_dokumen,
      nama: p.nama_project,
      dinas: p.dinas,
      pic_dinas: p.pic_dinas || '',
      tujuan: p.tujuan,
      deskripsi: p.deskripsi || '',
      tgl_masuk: p.tgl_masuk || '',
      tgl_target: p.tgl_target || '',
      terima_status: p.terima_status || '',
      terima_oleh: p.terima_oleh || '',
      terima_ts: fmtTs(p.terima_ts),
      terima_catatan: p.terima_catatan || '',
      dari: f.dari || p.created_by,
      dari_note: f.catatan || '',
      dari_ts: fmtTs(f.ts) || fmtTs(p.created_at),
    };
  };

  let pending = [];
  let rejected = [];
  let decided = [];

  if (adm || sec === 'PPC') {
    pending = ppcRows.filter((p) => p.terima_status === 'Pending');
    rejected = ppcRows.filter((p) => p.terima_status === 'Rejected');
  } else {
    pending = ppcRows.filter((p) => p.terima_status === 'Pending' && secOf(p) === sec);
    decided = ppcRows
      .filter((p) => (p.terima_status === 'Accepted' || p.terima_status === 'Rejected') && p.terima_oleh && secOf(p) === sec)
      .sort((a, b) => String(b.terima_ts || '').localeCompare(String(a.terima_ts || '')))
      .slice(0, 15);
  }

  return {
    pending: pending.map(pack),
    rejected: rejected.map(pack),
    decided: decided.map(pack),
  };
}

/**
 * Replicates H.assign & H.dispoList for any module with PIC_FIELD (starting with PPC).
 */
async function assignWork(user, modul, refId, { pic, instruksi, due }) {
  if (!PIC_FIELD[modul]) throw new AppError('Invalid module.', 400);
  if (!isSectionMgr(user, modul)) {
    throw new AppError('Only the section manager can assign work.', 403);
  }

  return withTransaction(async (conn) => {
    const tableMap = {
      ppc: 'ppc_requests',
      eng: 'eng_tenders',
      proc: 'procurements',
      prj: 'projects',
      ops: 'operations',
    };
    const table = tableMap[modul];
    const [recRows] = await conn.query(`SELECT * FROM \`${table}\` WHERE id = ? LIMIT 1 FOR UPDATE`, [refId]);
    if (!recRows.length) throw new AppError('Record not found.', 404);
    const rec = recRows[0];

    const picName = String(pic || '').trim();
    if (!picName) throw new AppError('Choose a person to assign.', 400);

    const [uRows] = await conn.query(
      "SELECT id, nama, role FROM users WHERE nama = ? AND aktif = 'Y' LIMIT 1",
      [picName]
    );
    const usr = uRows[0];
    if (!usr || ![SECTION[modul], `${SECTION[modul]}_MGR`, 'ADMIN'].includes(usr.role)) {
      throw new AppError('This person does not belong to this section.', 400);
    }

    const now = nowStr();
    const picCol = PIC_FIELD[modul];
    await conn.query(
      `UPDATE \`${table}\` SET \`${picCol}\` = ?, updated_at = ? WHERE id = ?`,
      [picName, now, rec.id]
    );

    const judul = modul === 'ops' ? rec.judul : rec.nama_project;
    await conn.query(
      `INSERT INTO dispositions (id, modul, ref_id, ppc_id, judul, dari, kepada, instruksi, due, ts)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        makeId('dsp'),
        modul,
        rec.id,
        modul === 'ppc' ? rec.id : rec.ppc_id || '',
        judul,
        user.nama,
        picName,
        String(instruksi || '').slice(0, 1000),
        due || null,
        now,
      ]
    );

    await logActivity(conn, user, 'disposisi', modul, rec.id);
    return true;
  });
}

async function listDispositions(user, modul, refId) {
  if (!PIC_FIELD[modul]) throw new AppError('Invalid module.', 400);
  need(user, modul, 'read');
  const [rows] = await pool.query(
    'SELECT * FROM dispositions WHERE modul = ? AND ref_id = ? ORDER BY ts DESC',
    [modul, refId]
  );
  return rows.map(serializeDispo);
}

async function getChain(user, ppcId) {
  const [ppcRows] = await pool.query('SELECT * FROM ppc_requests WHERE id = ? LIMIT 1', [ppcId]);
  if (!ppcRows.length) throw new AppError('Request not found.', 404);

  const [engRows] = await pool.query('SELECT * FROM eng_tenders WHERE ppc_id = ? ORDER BY created_at ASC', [ppcId]);
  const [procRows] = await pool.query('SELECT * FROM procurements WHERE ppc_id = ? ORDER BY created_at ASC', [ppcId]);
  const [prjRows] = await pool.query('SELECT * FROM projects WHERE ppc_id = ? ORDER BY created_at ASC', [ppcId]);
  const [progRows] = await pool.query(
    'SELECT * FROM progress_logs WHERE ppc_id = ? ORDER BY tanggal DESC, ts DESC LIMIT 15',
    [ppcId]
  );

  return {
    ppc: serializePpc(ppcRows[0]),
    eng: engRows,
    proc: procRows,
    prj: prjRows,
    timeline: progRows,
  };
}

module.exports = {
  listPpc,
  getPpcById,
  savePpc,
  removePpc,
  purgePpcPreview,
  purgePpc,
  routePpc,
  routeHistory,
  incomingFor,
  assignWork,
  listDispositions,
  getChain,
};
