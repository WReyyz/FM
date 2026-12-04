'use strict';

const fs = require('fs/promises');
const path = require('path');
const { pool, withTransaction } = require('../config/db');
const env = require('../config/env');
const { ENT, DOCREAD, DOCCAT, DOCKEY, PIC_FIELD } = require('../config/constants');
const { AppError } = require('../utils/errors');
const { makeId } = require('../utils/crypto');
const { nowStr, fmtTs } = require('../utils/dates');
const { logActivity } = require('../utils/audit');
const { baseRole, canWork, need } = require('../middlewares/rbac');

async function getRecordByModule(connOrPool, modul, refId) {
  const ent = ENT[modul];
  if (!ent) throw new AppError('Invalid module.', 400);
  const [rows] = await connOrPool.query(`SELECT * FROM \`${ent.table}\` WHERE id = ? LIMIT 1`, [refId]);
  return rows[0] || null;
}

async function getDocCategories(modul) {
  const key = DOCKEY[modul];
  if (!key) return DOCCAT[modul] || [];
  const [rows] = await pool.query(
    'SELECT nilai FROM master_options WHERE kategori = ? ORDER BY id ASC',
    [key]
  );
  return rows.length ? rows.map((r) => r.nilai) : (DOCCAT[modul] || []);
}

async function listDocs(user, modul, refId) {
  if (!DOCREAD[modul]) throw new AppError('Invalid module.', 400);
  const rec = await getRecordByModule(pool, modul, refId);
  if (!rec) throw new AppError('Record not found.', 404);

  const refs = [[modul, rec.id]];
  if (modul === 'prj') refs.push(['proc', rec.proc_id], ['eng', rec.eng_id], ['ppc', rec.ppc_id]);
  else if (modul === 'proc') refs.push(['eng', rec.eng_id], ['ppc', rec.ppc_id]);
  else if (modul === 'eng') refs.push(['ppc', rec.ppc_id]);
  else if (modul === 'ops') refs.push(['ppc', rec.ppc_id]);
  else if (modul === 'insp') refs.push(['ops', rec.ops_id], ['ppc', rec.ppc_id]);

  const validRefs = refs.filter(([m, id]) => {
    if (!id) return false;
    return user.role === 'ADMIN' || (DOCREAD[m] || []).includes(baseRole(user.role));
  });

  if (!validRefs.length) return [];

  const clauses = validRefs.map(() => '(modul = ? AND ref_id = ?)').join(' OR ');
  const params = validRefs.flat();
  const [docs] = await pool.query(
    `SELECT id, modul, ref_id, ppc_id, kategori, nama_file, mime, size, \`by\`, ts
     FROM documents
     WHERE ${clauses}
     ORDER BY ts DESC`,
    params
  );

  return docs.map((d) => ({
    id: d.id,
    modul: d.modul,
    ref_id: d.ref_id,
    ppc_id: d.ppc_id || '',
    kategori: d.kategori,
    nama_file: d.nama_file,
    mime: d.mime,
    size: String(d.size),
    by: d.by,
    ts: fmtTs(d.ts),
    own: d.modul === modul && d.ref_id === rec.id,
  }));
}

async function uploadDoc(user, modul, refId, kategori, file) {
  if (!DOCREAD[modul]) throw new AppError('Invalid module.', 400);
  need(user, modul, 'write');

  const cats = await getDocCategories(modul);
  if (!cats.includes(kategori)) {
    throw new AppError('Invalid document category.', 400);
  }
  if (!file || !file.buffer || !file.originalname) {
    throw new AppError('The file is empty.', 400);
  }
  if (file.size > env.maxUploadBytes) {
    throw new AppError(`The file is larger than ${env.maxUploadMb} MB.`, 400);
  }

  const rec = await getRecordByModule(pool, modul, refId);
  if (!rec) throw new AppError('Record not found.', 404);
  if (PIC_FIELD[modul] && !canWork(user, modul, rec)) {
    throw new AppError(
      'You cannot update this item right now: it is assigned to someone else, or it is waiting for manager verification.',
      403
    );
  }

  const ppcId = modul === 'ppc' ? rec.id : (rec.ppc_id || null);
  const safeName = String(file.originalname).replace(/[\\/:*?"<>|]/g, '_').slice(0, 120);
  const docId = makeId('doc');
  const folderName = ppcId ? ppcId : 'operations';
  const relPath = `${folderName}/${docId}_${safeName}`;
  const absDir = path.resolve(env.storageDir, folderName);
  const absFile = path.resolve(env.storageDir, relPath);

  await fs.mkdir(absDir, { recursive: true });
  await fs.writeFile(absFile, file.buffer);

  try {
    const now = nowStr();
    await withTransaction(async (conn) => {
      await conn.query(
        `INSERT INTO documents (id, modul, ref_id, ppc_id, kategori, nama_file, file_path, mime, size, \`by\`, ts)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          docId,
          modul,
          rec.id,
          ppcId,
          kategori,
          safeName,
          relPath,
          file.mimetype || 'application/octet-stream',
          file.size,
          user.nama,
          now,
        ]
      );
      await logActivity(conn, user, 'upload', modul, rec.id);
    });
  } catch (err) {
    await fs.unlink(absFile).catch(() => {});
    throw err;
  }

  return {
    id: docId,
    modul,
    ref_id: rec.id,
    ppc_id: ppcId || '',
    kategori,
    nama_file: safeName,
    mime: file.mimetype || 'application/octet-stream',
    size: String(file.size),
    by: user.nama,
    ts: fmtTs(nowStr()),
  };
}

async function getDocFile(user, docId) {
  const [rows] = await pool.query('SELECT * FROM documents WHERE id = ? LIMIT 1', [docId]);
  if (!rows.length) throw new AppError('Document not found.', 404);
  const d = rows[0];

  if (user.role !== 'ADMIN' && !(DOCREAD[d.modul] || []).includes(baseRole(user.role))) {
    throw new AppError('You are not allowed to open this document.', 403);
  }

  const absPath = path.resolve(env.storageDir, d.file_path);
  if (!absPath.startsWith(path.resolve(env.storageDir))) {
    throw new AppError('Invalid document path.', 400);
  }

  try {
    await fs.access(absPath);
  } catch (_) {
    throw new AppError('Document file missing on storage.', 404);
  }

  return {
    name: d.nama_file,
    mime: d.mime,
    absPath,
  };
}

async function deleteDoc(user, docId) {
  const filePath = await withTransaction(async (conn) => {
    const [rows] = await conn.query('SELECT * FROM documents WHERE id = ? LIMIT 1 FOR UPDATE', [docId]);
    if (!rows.length) throw new AppError('Document not found.', 404);
    const d = rows[0];

    need(user, d.modul, 'write');
    if (ENT[d.modul]) {
      const rec = await getRecordByModule(conn, d.modul, d.ref_id);
      if (rec && PIC_FIELD[d.modul] && !canWork(user, d.modul, rec)) {
        throw new AppError(
          'You cannot update this item right now: it is assigned to someone else, or it is waiting for manager verification.',
          403
        );
      }
    }

    await conn.query('DELETE FROM documents WHERE id = ?', [docId]);
    await logActivity(conn, user, 'hapus-dokumen', d.modul, d.ref_id);
    return d.file_path;
  });

  if (filePath) {
    const absPath = path.resolve(env.storageDir, filePath);
    if (absPath.startsWith(path.resolve(env.storageDir))) {
      await fs.unlink(absPath).catch(() => {});
    }
  }
  return true;
}

module.exports = {
  listDocs,
  uploadDoc,
  getDocFile,
  deleteDoc,
};
