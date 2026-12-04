'use strict';

const { pool } = require('../config/db');
const { ENT, MASTER_DEF, STAGE_W, STATUS, DOCCAT } = require('../config/constants');
const { can } = require('../middlewares/rbac');
const { getSettings, getHolidaySet } = require('./settings.service');
const { computeVendorPerf } = require('./vendor.service');

async function getRefs(user) {
  const [
    [ppcRows],
    [engRows],
    [procRows],
    [prjRows],
    [opsRows],
    vendorsPerf,
    [userRows],
    [masterRows],
    [holidayRows],
    settings,
  ] = await Promise.all([
    pool.query('SELECT id, no_dokumen, nama_project, tujuan, status, terima_status FROM ppc_requests ORDER BY created_at ASC'),
    pool.query('SELECT id, ppc_id, no_tender, nama_project, status FROM eng_tenders ORDER BY created_at ASC'),
    pool.query('SELECT id, ppc_id, eng_id, no_tender, no_po, nama_project, status, pemenang, vendor_diundang, tf_start, tf_finish, nilai_po FROM procurements ORDER BY created_at ASC'),
    pool.query('SELECT id, no_po, nama_project, status, vendor FROM projects ORDER BY created_at ASC'),
    pool.query('SELECT id, judul, status FROM operations ORDER BY created_at ASC'),
    computeVendorPerf(pool),
    pool.query("SELECT nama, role FROM users WHERE aktif = 'Y' ORDER BY nama ASC"),
    pool.query('SELECT kategori, nilai, parent, bobot FROM master_options ORDER BY id ASC'),
    pool.query('SELECT tanggal FROM holidays ORDER BY tanggal ASC'),
    getSettings(pool),
  ]);

  const master = {};
  for (const m of masterRows) {
    if (!master[m.kategori]) master[m.kategori] = [];
    master[m.kategori].push({
      nilai: m.nilai,
      parent: m.parent || '',
      bobot: m.bobot == null ? '' : String(m.bobot),
    });
  }
  for (const cat of Object.keys(MASTER_DEF)) {
    if (!master[cat]) {
      master[cat] = MASTER_DEF[cat].map((v, i) => ({
        nilai: v,
        parent: '',
        bobot: STAGE_W[cat] ? String(STAGE_W[cat][i]) : '',
      }));
    }
  }

  const users = { PPC: [], ENGINEERING: [], PROCUREMENT: [], PROJECT: [], OPERATION: [] };
  for (const u of userRows) {
    for (const sec of Object.keys(users)) {
      if (u.role === sec || u.role === `${sec}_MGR` || u.role === 'ADMIN') {
        users[sec].push(u.nama);
      }
    }
  }

  return {
    ppc: ppcRows.map((x) => ({
      id: x.id,
      no: x.no_dokumen,
      nama: x.nama_project,
      tujuan: x.tujuan,
      status: x.status,
      terima: x.terima_status || '',
    })),
    eng: engRows.map((x) => ({
      id: x.id,
      ppc_id: x.ppc_id,
      no: x.no_tender,
      nama: x.nama_project,
      status: x.status,
    })),
    proc: procRows.map((x) => ({
      id: x.id,
      ppc_id: x.ppc_id,
      eng_id: x.eng_id || '',
      no: x.no_po || x.no_tender,
      nama: x.nama_project,
      status: x.status,
      pemenang: x.pemenang || '',
      vendor_diundang: x.vendor_diundang || '',
      tf_start: x.tf_start || '',
      tf_finish: x.tf_finish || '',
      nilai_po: x.nilai_po == null ? '' : String(x.nilai_po),
      no_po: x.no_po || '',
    })),
    prj: prjRows.map((x) => ({
      id: x.id,
      no: x.no_po || '',
      nama: x.nama_project,
      status: x.status,
      vendor: x.vendor || '',
    })),
    ops: opsRows.map((x) => ({
      id: x.id,
      no: '',
      nama: x.judul,
      status: x.status,
    })),
    vendors: vendorsPerf.map((v) => {
      const c = { ...v };
      delete c.aspects;
      return c;
    }),
    users,
    master,
    masterCats: Object.keys(master).sort(),
    holidays: holidayRows.map((h) => h.tanggal).filter(Boolean),
    settings,
  };
}

async function getBootstrap(user) {
  const perms = {};
  for (const k of Object.keys(ENT)) {
    perms[k] = { read: can(user, k, 'read'), write: can(user, k, 'write') };
  }
  const refs = await getRefs(user);
  return {
    user,
    refs,
    status: STATUS,
    doccat: DOCCAT,
    perms,
  };
}

module.exports = {
  getSettings,
  getHolidaySet,
  getRefs,
  getBootstrap,
};
