/**
 * MONITORING PROJECT — Google Apps Script Web App
 * Alur: PPC → Engineering → Procurement → Project → Performa Vendor
 *
 * Cara pakai: jalankan fungsi setup() satu kali dari editor, lalu Deploy > Web app.
 * Login awal: admin / admin123  (segera ganti di menu "Akun Saya").
 */

const TZ = 'Asia/Jakarta';
const SESSION_SEC = 14400;               // sesi login maksimal 4 jam
const MAX_UPLOAD = 12 * 1024 * 1024;     // batas upload per file (byte)
const ROLES = ['ADMIN', 'PPC', 'ENGINEERING', 'PROCUREMENT', 'PROJECT', 'OPERATION', 'PPC_MGR', 'ENGINEERING_MGR', 'PROCUREMENT_MGR', 'PROJECT_MGR', 'OPERATION_MGR'];
/* Kolom PIC internal tiap modul: manager mendisposisi pekerjaan dengan mengisi kolom ini */
const PIC_FIELD = { ppc: 'pic_internal', eng: 'engineer', proc: 'procurement_pic', prj: 'inspector', ops: 'pic' };
const SECTION = { ppc: 'PPC', eng: 'ENGINEERING', proc: 'PROCUREMENT', prj: 'PROJECT', ops: 'OPERATION' };
/* Routing permohonan: "Forward to" -> bagian penerima. Manager bagian penerima menerima / menolak / mengalihkan. */
/* Verifikasi: staf mengirim hasil kerja, manager menyetujui / mengembalikan / menyerahkan ke manager bagian lain */
const VERIF_MODS = { eng: 1, proc: 1, prj: 1, ops: 1 };
const COMPLETE = { eng: ['Selesai'], proc: ['PO Terbit'], prj: ['Selesai', 'Serah Terima', 'Garansi'], ops: ['Done'] };
const DOWN = { eng: 'Review', proc: 'Evaluasi', prj: 'Berjalan', ops: 'In progress' };
const FORWARD_TO = ['Engineering', 'Operations', 'Procurement', 'Project', 'Others'];
const DEST_SECTION = { 'Engineering': 'ENGINEERING', 'Customize': 'ENGINEERING', 'Operations': 'OPERATION', 'Operasional': 'OPERATION', 'Procurement': 'PROCUREMENT', 'Project': 'PROJECT' };
function accepted_(p) { return !p.terima_status || p.terima_status === 'Accepted'; }   // data lama (kosong) dianggap sudah diterima
function routeLog_(u, p, aksi, note) { insert_('ROUTE', { id: id_('rt'), ppc_id: p.id, judul: p.nama_project, dari: u.nama, dari_role: u.role, tujuan: p.tujuan, aksi: aksi, catatan: note || '', ts: nowStr_() }); }
const TECH = ['civil', 'mechanical', 'electrical', 'plumbing', 'customize', 'others'];
const NONT = ['administrasi', 'biaya', 'safety', 'komunikasi'];
let SS_ = null;
const CHK_ = {};

/* ================= SKEMA DATABASE (Google Sheets) ================= */
const SHEETS = {
  Users: ['id', 'username', 'nama', 'role', 'salt', 'hash', 'aktif', 'created_at'],
  Master: ['id', 'kategori', 'nilai', 'parent', 'bobot'],
  Vendors: ['id', 'nama', 'kategori', 'kontak', 'telp', 'email', 'alamat', 'aktif'],
  Holidays: ['id', 'tanggal', 'keterangan'],
  Settings: ['key', 'value'],
  PPC: ['id', 'no_dokumen', 'nama_project', 'no_surat', 'dinas', 'pic_dinas', 'tgl_masuk', 'tgl_target', 'deskripsi', 'tujuan', 'status', 'created_by', 'created_at', 'updated_at', 'pic_internal', 'terima_status', 'terima_oleh', 'terima_ts', 'terima_catatan'],
  ENG: ['id', 'ppc_id', 'nama_project', 'no_tender', 'engineer', 'tgl_start', 'tgl_finish', 'hari_kerja', 'estimasi_harga', 'deskripsi', 'status', 'progress', 'created_by', 'created_at', 'updated_at', 'verif_status', 'verif_by', 'verif_ts', 'verif_note', 'ho_to', 'ho_status', 'ho_by', 'ho_ts', 'ho_note'],
  PROC: ['id', 'ppc_id', 'eng_id', 'nama_project', 'no_tender', 'procurement_pic', 'tgl_tender', 'vendor_diundang', 'ringkasan', 'pemenang', 'nilai_po', 'no_po', 'tgl_po', 'tf_start', 'tf_finish', 'status', 'progress', 'created_by', 'created_at', 'updated_at', 'verif_status', 'verif_by', 'verif_ts', 'verif_note', 'ho_to', 'ho_status', 'ho_by', 'ho_ts', 'ho_note'],
  PRJ: ['id', 'ppc_id', 'eng_id', 'proc_id', 'nama_project', 'no_po', 'vendor', 'inspector', 'tgl_mulai', 'tgl_target', 'tgl_selesai', 'tgl_serah_terima', 'garansi_bulan', 'garansi_akhir', 'catatan', 'status', 'progress', 'created_by', 'created_at', 'updated_at', 'verif_status', 'verif_by', 'verif_ts', 'verif_note', 'ho_to', 'ho_status', 'ho_by', 'ho_ts', 'ho_note'],
  ROUTE: ['id', 'ppc_id', 'judul', 'dari', 'dari_role', 'tujuan', 'aksi', 'catatan', 'ts'],
  VERIF: ['id', 'modul', 'ref_id', 'ppc_id', 'judul', 'dari', 'kepada', 'aksi', 'catatan', 'ke_bagian', 'ts'],
  DISPO: ['id', 'modul', 'ref_id', 'ppc_id', 'judul', 'dari', 'kepada', 'instruksi', 'due', 'ts'],
  OPS: ['id', 'ppc_id', 'nama_project', 'judul', 'lokasi', 'deskripsi', 'pic', 'tim', 'prioritas', 'tgl_mulai', 'tgl_target', 'tgl_selesai', 'status', 'progress', 'created_by', 'created_at', 'updated_at', 'verif_status', 'verif_by', 'verif_ts', 'verif_note', 'ho_to', 'ho_status', 'ho_by', 'ho_ts', 'ho_note'],
  INSP: ['id', 'ops_id', 'ppc_id', 'ref', 'tanggal', 'lokasi', 'inspector', 'hasil', 'temuan', 'rekomendasi', 'tl_target', 'tl_status', 'created_by', 'created_at', 'updated_at'],
  OFFERS: ['id', 'ppc_id', 'proc_id', 'vendor', 'tgl_penawaran', 'tgl_klarifikasi', 'nilai', 'status', 'catatan', 'created_by', 'created_at', 'updated_at'],
  PAY: ['id', 'ppc_id', 'proc_id', 'nama_project', 'termin', 'persen', 'trigger', 'nilai', 'status', 'tgl_ajuan', 'tgl_bayar', 'no_ref', 'catatan', 'created_by', 'created_at', 'updated_at', 'jenis'],
  EVALS: ['id', 'ppc_id', 'prj_id', 'nama_project', 'vendor', 'tanggal', 'civil', 'mechanical', 'electrical', 'plumbing', 'customize', 'others', 'administrasi', 'biaya', 'safety', 'komunikasi', 'skor_teknis', 'skor_nonteknis', 'skor_total', 'catatan', 'created_by', 'created_at', 'updated_at'],
  PROGRESS: ['id', 'modul', 'ref_id', 'ppc_id', 'tanggal', 'persen', 'deskripsi', 'catatan', 'by', 'ts', 'tahapan'],
  DOCS: ['id', 'modul', 'ref_id', 'ppc_id', 'kategori', 'nama_file', 'file_id', 'mime', 'size', 'by', 'ts'],
  LOG: ['ts', 'user', 'aksi', 'modul', 'ref']
};

/* Hak akses per entitas. ADMIN selalu boleh semuanya. */
const ENT = {
  ppc:      { sheet: 'PPC',      read: ['PPC'],                         write: ['PPC'] },
  eng:      { sheet: 'ENG',      read: ['ENGINEERING'],                 write: ['ENGINEERING'] },
  proc:     { sheet: 'PROC',     read: ['PROCUREMENT'],                 write: ['PROCUREMENT'] },
  prj:      { sheet: 'PRJ',      read: ['PROJECT'],                     write: ['PROJECT'] },
  ops:      { sheet: 'OPS',      read: ['OPERATION'],                   write: ['OPERATION'] },
  insp:     { sheet: 'INSP',     read: ['OPERATION'],                   write: ['OPERATION'] },
  offers:   { sheet: 'OFFERS',   read: ['PROCUREMENT'],                 write: ['PROCUREMENT'] },
  pay:      { sheet: 'PAY',      read: ['PROCUREMENT', 'PROJECT'],      write: ['PROCUREMENT'] },
  evals:    { sheet: 'EVALS',    read: ['PROJECT', 'PROCUREMENT'],      write: ['PROJECT'] },
  vendors:  { sheet: 'Vendors',  read: ['PROCUREMENT', 'PROJECT', 'ENGINEERING'], write: ['PROCUREMENT'] },
  users:    { sheet: 'Users',    read: [], write: [] },
  master:   { sheet: 'Master',   read: [], write: [] },
  holidays: { sheet: 'Holidays', read: [], write: [] }
};
/* Siapa yang boleh melihat dokumen dari tiap tahap (agar alur tersambung) */
const DOCREAD = {
  ppc: ['PPC', 'ENGINEERING', 'PROCUREMENT', 'PROJECT', 'OPERATION'],
  eng: ['ENGINEERING', 'PROCUREMENT', 'PROJECT'],
  proc: ['PROCUREMENT', 'PROJECT'],
  prj: ['PROJECT'],
  offers: ['PROCUREMENT'],
  pay: ['PROCUREMENT'],
  ops: ['OPERATION'],
  insp: ['OPERATION']
};
const DOCCAT = {
  ppc: ['Request Letter', 'Requester Attachments', 'Others'],
  eng: ['Tender Document', 'Drawings', 'BoQ', 'Cost Estimate', 'Others'],
  proc: ['Vendor Comparison', 'Tender Summary', 'PO', 'Winner Documents', 'Time Frame', 'Others'],
  offers: ['Bid Document', 'Clarification', 'Others'],
  prj: ['PO', 'Tender Document', 'Bid', 'BoQ', 'Drawings', 'Time Frame', 'Handover', 'Warranty', 'Others'],
  pay: ['Invoice', 'Payment Proof', 'Progress Report', 'Others'],
  ops: ['Work Order', 'Site Photo', 'Report', 'Others'],
  insp: ['Finding Photo', 'Inspection Report', 'Others']
};
/* Daftar dropdown bawaan yang bisa diubah Administrator lewat menu Master Dropdown */
const DOCKEY = { ppc: 'Dokumen PPC', eng: 'Dokumen Engineering', proc: 'Dokumen Procurement', offers: 'Dokumen Penawaran', prj: 'Dokumen Project', pay: 'Dokumen Pembayaran', ops: 'Dokumen Operations', insp: 'Dokumen Inspection' };
const MASTER_DEF = {
  'Tujuan PPC': ['Engineering', 'Operations', 'Procurement', 'Project', 'Others'],
  'Kategori Vendor': ['Civil', 'Mechanical', 'Electrical', 'Plumbing', 'Multi-discipline', 'Others'],
  'Dokumen PPC': DOCCAT.ppc, 'Dokumen Engineering': DOCCAT.eng, 'Dokumen Procurement': DOCCAT.proc,
  'Dokumen Penawaran': DOCCAT.offers, 'Dokumen Project': DOCCAT.prj, 'Dokumen Pembayaran': DOCCAT.pay, 'Dokumen Operations': DOCCAT.ops, 'Dokumen Inspection': DOCCAT.insp,
  'Tahapan Operations': ['Mobilization', 'Site preparation', 'Execution', 'Quality check', 'Completion'],
  'Tahapan Engineering': ['Data collection and survey', 'Design drawings', 'BoQ preparation', 'Cost estimate (OE/HPS)', 'Tender document drafting', 'Review and finalization'],
  'Tahapan Procurement': ['Vendor shortlist', 'Tender invitation', 'Pre-bid briefing', 'Bid submission', 'Clarification and evaluation', 'Winner award and PO'],
  'Tahapan Project': ['Mobilization', 'Preparatory work', 'Main works', 'Finishing', 'Testing and commissioning', 'Handover']
};
/* Bobot bawaan tiap tahapan (%), urut sesuai daftar di atas. Bisa diubah di Master Dropdown. */
const STAGE_W = {
  'Tahapan Engineering': [10, 20, 20, 15, 25, 10],
  'Tahapan Procurement': [10, 15, 15, 20, 25, 15],
  'Tahapan Project': [10, 15, 50, 10, 10, 5],
  'Tahapan Operations': [10, 15, 50, 15, 10]
};
const STATUS = {
  ppc: ['Baru', 'Diteruskan', 'Selesai', 'Dibatalkan'],
  eng: ['Belum Mulai', 'Proses', 'Review', 'Selesai', 'Hold'],
  proc: ['Persiapan', 'Tender Berjalan', 'Evaluasi', 'PO Terbit', 'Batal'],
  prj: ['Persiapan', 'Berjalan', 'Selesai', 'Serah Terima', 'Garansi', 'Hold'],
  offers: ['Diundang', 'Menawar', 'Klarifikasi', 'Gugur', 'Pemenang'],
  pay: ['Belum Dibayar', 'Diajukan', 'Dibayar'],
  ops: ['Not started', 'In progress', 'On hold', 'Done']
};
const DEFAULTS = {
  app_title: 'Facility Management', lang_en: '0', kode_tender: 'ENG',
  bobot_teknis: '60', bobot_nonteknis: '40', ambang_layak: '70',
  w_civil: '20', w_mechanical: '20', w_electrical: '20', w_plumbing: '15', w_customize: '15', w_others: '10',
  w_administrasi: '25', w_biaya: '25', w_safety: '30', w_komunikasi: '20',
  retensi_persen: '5',
  root_folder_id: ''
};
const CHILD = {
  ppc: [['ENG', 'ppc_id'], ['PROC', 'ppc_id'], ['PRJ', 'ppc_id'], ['OPS', 'ppc_id']],
  ops: [['INSP', 'ops_id']],
  eng: [['PROC', 'eng_id']],
  proc: [['PRJ', 'proc_id'], ['OFFERS', 'proc_id'], ['PAY', 'proc_id']],
  prj: [['EVALS', 'prj_id']]
};

/* ================= SETUP & ENTRY POINT ================= */
function setup() {
  const p = PropertiesService.getScriptProperties();
  let ss = null;
  try { ss = SpreadsheetApp.getActiveSpreadsheet(); } catch (e) {}
  if (!ss && p.getProperty('DB_ID')) ss = SpreadsheetApp.openById(p.getProperty('DB_ID'));
  if (!ss) ss = SpreadsheetApp.create('DB Monitoring Project');
  p.setProperty('DB_ID', ss.getId());
  SS_ = ss;
  Object.keys(SHEETS).forEach(function (n) {
    const cols = SHEETS[n];
    let sh = ss.getSheetByName(n) || ss.insertSheet(n);
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold').setBackground('#14323a').setFontColor('#ffffff');
      sh.setFrozenRows(1);
    }
    sh.getRange(1, 1, sh.getMaxRows(), cols.length).setNumberFormat('@'); // simpan semua sebagai teks
  });
  ss.getSheets().forEach(function (s) {
    if (/^(Sheet ?1|Lembar ?1)$/i.test(s.getName()) && s.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(s);
  });
  if (!readAll_('Users').length) {
    const salt = Utilities.getUuid();
    insert_('Users', { id: 'usr_admin', username: 'admin', nama: 'Administrator', role: 'ADMIN', salt: salt, hash: hash_(salt, 'admin123'), aktif: 'Y', created_at: nowStr_() });
  }
  if (!readAll_('Master').length) {
    [['Dinas', 'Dinas Pekerjaan Umum', ''], ['Dinas', 'Dinas Kesehatan', ''], ['Dinas', 'Dinas Pendidikan', ''],
     ['PIC', 'Budi Santoso', 'Dinas Pekerjaan Umum'], ['PIC', 'Siti Rahma', 'Dinas Kesehatan'], ['PIC', 'Andi Pratama', 'Dinas Pendidikan']
    ].forEach(function (m) { insert_('Master', { id: id_('mst'), kategori: m[0], nilai: m[1], parent: m[2] }); });
  }
  Object.keys(DEFAULTS).forEach(function (k) {
    if (!readAll_('Settings').some(function (r) { return r.key === k; })) insert_('Settings', { key: k, value: DEFAULTS[k] });
  });
  seedMaster_();
  rootFolder_();
  Logger.log('Setup selesai. Database: ' + ss.getUrl());
}

function doGet() {
  if (!PropertiesService.getScriptProperties().getProperty('DB_ID')) setup();
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Facility Management')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/* ================= RPC (satu pintu untuk semua panggilan klien) ================= */
function rpc(token, method, args) {
  try {
    const cache = CacheService.getScriptCache();
    if (method === 'logout') { cache.remove('s_' + token); return { ok: true, data: true }; }
    let user = null;
    if (method !== 'login') {
      const s = cache.get('s_' + token);
      if (!s) return { ok: false, code: 'AUTH', error: 'Your session has expired. Please sign in again.' };
      user = JSON.parse(s);
    }
    if (!Object.prototype.hasOwnProperty.call(H, method)) throw new Error('Unknown command.');
    return { ok: true, data: H[method](user, args || {}) };
  } catch (e) {
    return { ok: false, error: String(e && e.message || e) };
  }
}

/* ================= HELPER DATABASE ================= */
function ss_() {
  if (SS_) return SS_;
  const id = PropertiesService.getScriptProperties().getProperty('DB_ID');
  if (id) SS_ = SpreadsheetApp.openById(id);
  else SS_ = SpreadsheetApp.getActiveSpreadsheet();
  return SS_;
}
const SH_ = {};   // objek sheet per eksekusi (hindari getSheetByName berulang)
function sh_(n) {
  if (SH_[n]) return SH_[n];
  let s = ss_().getSheetByName(n);
  const cc = CacheService.getScriptCache(), flag = 'chk_' + n + '_' + (SHEETS[n] ? SHEETS[n].length : 0);
  if (s && SHEETS[n] && !cc.get(flag)) {   // migrasi: tambahkan kolom baru bila skema bertambah (dicek sekali per versi skema)
    const c0 = SHEETS[n];
    if (s.getLastColumn() < c0.length) {
      s.getRange(1, 1, 1, c0.length).setValues([c0]).setFontWeight('bold').setBackground('#14323a').setFontColor('#ffffff');
      s.getRange(1, 1, s.getMaxRows(), c0.length).setNumberFormat('@');
    }
    cc.put(flag, '1', 21600);
  }
  if (!s && SHEETS[n]) {
    const cols = SHEETS[n]; s = ss_().insertSheet(n);
    s.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold').setBackground('#14323a').setFontColor('#ffffff');
    s.setFrozenRows(1); s.getRange(1, 1, s.getMaxRows(), cols.length).setNumberFormat('@');
  }
  if (!s) throw new Error('Sheet ' + n + ' does not exist. Run setup().');
  SH_[n] = s; return s;
}
function norm_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  return v === null || v === undefined ? '' : String(v);
}
function readSheet_(name) {
  const sh = sh_(name), cols = SHEETS[name], last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, cols.length).getValues().map(function (r) {
    const o = {}; cols.forEach(function (c, i) { o[c] = norm_(r[i]); }); return o;
  });
}
/* Pembacaan data dipercepat: (1) memo dalam satu eksekusi, (2) CacheService lintas permintaan.
   Setiap tulis (insert_/update_/deleteWhere_) menaikkan versi sheet sehingga cache lama otomatis tidak dipakai. */
const MEM_ = {}, CACHE_TTL = 900, CHUNK = 30000;
function cacheVer_(name) {
  const c = CacheService.getScriptCache(); let v = c.get('v_' + name);
  if (!v) { v = String(Date.now()); c.put('v_' + name, v, 21600); }
  return v;
}
function bust_(name) {
  delete MEM_[name]; if (name === 'LOG') return;
  try { CacheService.getScriptCache().put('v_' + name, String(Date.now()) + Math.floor(Math.random() * 1000), 21600); } catch (e) {}
}
function clearCache() { Object.keys(SHEETS).forEach(function (n) { bust_(n); }); }   // jalankan manual bila Anda mengedit sheet langsung
function readAll_(name) {
  if (MEM_[name]) return MEM_[name].slice();
  let rows = null, key = null; const c = CacheService.getScriptCache(), cacheable = name !== 'LOG';
  if (cacheable) {
    try {
      key = 'd_' + name + '_' + cacheVer_(name);
      const n = Number(c.get(key + '_n') || 0);
      if (n > 0) {
        const keys = []; for (let i = 0; i < n; i++) keys.push(key + '_' + i);
        const got = c.getAll(keys); let txt = '';
        for (let i = 0; i < n; i++) { const part = got[key + '_' + i]; if (part === undefined) { txt = null; break; } txt += part; }
        if (txt !== null) rows = JSON.parse(txt);
      }
    } catch (e) { rows = null; }
  }
  if (!rows) {
    rows = readSheet_(name);
    if (cacheable) {
      try {
        const txt = JSON.stringify(rows);
        if (txt.length < 900000) {
          const m = {}, n = Math.max(1, Math.ceil(txt.length / CHUNK));
          for (let i = 0; i < n; i++) m[key + '_' + i] = txt.slice(i * CHUNK, (i + 1) * CHUNK);
          m[key + '_n'] = String(n); c.putAll(m, CACHE_TTL);
        }
      } catch (e) {}
    }
  }
  MEM_[name] = rows; return rows.slice();
}
function rowOf_(cols, o) { return cols.map(function (c) { return o[c] === undefined || o[c] === null ? '' : String(o[c]); }); }
function insert_(name, obj) {
  const sh = sh_(name), cols = SHEETS[name];
  sh.getRange(sh.getLastRow() + 1, 1, 1, cols.length).setValues([rowOf_(cols, obj)]);
  bust_(name);
}
function update_(name, id, patch) {
  const sh = sh_(name), cols = SHEETS[name], last = sh.getLastRow();
  if (last < 2) throw new Error('Record not found.');
  const vals = sh.getRange(2, 1, last - 1, cols.length).getValues();
  const i = vals.findIndex(function (r) { return String(r[0]) === String(id); });
  if (i < 0) throw new Error('Record not found.');
  const cur = {}; cols.forEach(function (c, j) { cur[c] = norm_(vals[i][j]); });
  const row = Object.assign(cur, patch);
  sh.getRange(i + 2, 1, 1, cols.length).setValues([rowOf_(cols, row)]);
  bust_(name);
  return row;
}
function deleteWhere_(name, pred) {
  const sh = sh_(name), cols = SHEETS[name], last = sh.getLastRow(), gone = [];
  if (last < 2) return gone;
  const vals = sh.getRange(2, 1, last - 1, cols.length).getValues();
  for (let i = vals.length - 1; i >= 0; i--) {
    const o = {}; cols.forEach(function (c, j) { o[c] = norm_(vals[i][j]); });
    if (pred(o)) { gone.push(o); sh.deleteRow(i + 2); }
  }
  if (gone.length) bust_(name);
  return gone;
}
function byId_(name, id) {
  const k = SHEETS[name][0];
  return readAll_(name).find(function (r) { return r[k] === id; }) || null;
}
function withLock_(fn) {
  const l = LockService.getScriptLock();
  try { l.waitLock(30000); } catch (e) { throw new Error('The server is busy with other requests. Please try again in a few seconds.'); }
  try { return fn(); } finally { l.releaseLock(); }
}
function nowStr_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm'); }
function today_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'); }
function id_(p) { return p + '_' + Utilities.getUuid().replace(/-/g, '').slice(0, 10); }
function log_(u, aksi, modul, ref) {
  try { insert_('LOG', { ts: nowStr_(), user: u ? u.nama : '-', aksi: aksi, modul: modul, ref: ref || '' }); } catch (e) {}
}
function req_(r, keys) {
  keys.forEach(function (k) { if (r[k] === undefined || r[k] === null || String(r[k]).trim() === '') throw new Error('Required field: ' + k.replace(/_/g, ' ')); });
}

/* ================= TANGGAL, HARI KERJA, PENOMORAN ================= */
function pd_(s) { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null; }
function holMap_() { const o = {}; readAll_('Holidays').forEach(function (h) { if (h.tanggal) o[h.tanggal] = 1; }); return o; }
function workdays_(a, b) {
  const s = pd_(a), e = pd_(b); if (!s || !e || e < s) return '';
  const hol = holMap_(); let n = 0;
  for (const d = new Date(s); d <= e; d.setUTCDate(d.getUTCDate() + 1)) {
    const w = d.getUTCDay();
    if (w === 0 || w === 6 || hol[d.toISOString().slice(0, 10)]) continue;
    n++;
  }
  return n;
}
function addMonths_(s, m) {
  const d = pd_(s); m = Number(m);
  if (!d || !m) return '';
  const day = d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + m);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.toISOString().slice(0, 10);
}
/* Format: 001/KODE/TAHUN[/Rev.0] — counter per kode per tahun */
function nextNo_(code, withRev, commit) {
  const y = Utilities.formatDate(new Date(), TZ, 'yyyy'), p = PropertiesService.getScriptProperties();
  const key = 'cnt_' + code + '_' + y, n = Number(p.getProperty(key) || 0) + 1;
  if (commit !== false) p.setProperty(key, String(n));
  return ('00' + n).slice(-3) + '/' + code + '/' + y + (withRev ? '/Rev.0' : '');
}

/* ================= PENGATURAN & SKOR VENDOR ================= */
function getSettings_() {
  const o = Object.assign({}, DEFAULTS);
  readAll_('Settings').forEach(function (r) { o[r.key] = r.value; });
  if (o.app_title === 'Monitoring Project') o.app_title = 'Facility Management';
  return o;
}
function setSetting_(k, v) {
  const rows = readAll_('Settings'), i = rows.findIndex(function (r) { return r.key === k; });
  if (i >= 0) { sh_('Settings').getRange(i + 2, 2).setValue(String(v)); bust_('Settings'); } else insert_('Settings', { key: k, value: v });
}
function score_(r, S) {
  const grp = function (list) {
    let w = 0, s = 0;
    list.forEach(function (k) {
      const v = Number(r[k]);
      if (r[k] !== '' && r[k] != null && v >= 1 && v <= 5) { const wk = Number(S['w_' + k]) || 0; w += wk; s += wk * (v / 5 * 100); }
    });
    return w > 0 ? Math.round(s / w * 10) / 10 : null;
  };
  const T = grp(TECH), N = grp(NONT), gt = Number(S.bobot_teknis), gn = Number(S.bobot_nonteknis);
  let tot = null;
  if (T != null && N != null) tot = (T * gt + N * gn) / (gt + gn); else tot = T != null ? T : N;
  return { T: T, N: N, tot: tot == null ? null : Math.round(tot * 10) / 10 };
}
function vendorPerf_() {
  const S = getSettings_(), th = Number(S.ambang_layak), ev = readAll_('EVALS');
  return readAll_('Vendors').map(function (v) {
    const e = ev.filter(function (x) { return x.vendor === v.id; });
    const avg = function (f, mul) {
      const a = e.map(function (x) { return x[f]; }).filter(function (x) { return x !== ''; }).map(Number);
      return a.length ? Math.round(a.reduce(function (p, c) { return p + c; }, 0) / a.length * (mul || 1) * 10) / 10 : null;
    };
    const asp = {}; TECH.concat(NONT).forEach(function (k) { asp[k] = avg(k, 20); });
    const total = avg('skor_total');
    return { id: v.id, nama: v.nama, kategori: v.kategori, aktif: v.aktif, n: e.length, teknis: avg('skor_teknis'), nonteknis: avg('skor_nonteknis'), total: total, aspects: asp,
      status: total == null ? 'BELUM' : (total >= th ? 'LAYAK' : 'TIDAK LAYAK') };
  });
}

/* ================= AUTENTIKASI ================= */
function hash_(salt, pw) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + pw, Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
}
function baseRole_(r) { return String(r || '').replace(/_MGR$/, ''); }
function can_(u, ent, mode) { return u.role === 'ADMIN' || (ENT[ent][mode] || []).indexOf(baseRole_(u.role)) >= 0; }
function isSectionMgr_(u, modul) { return u.role === 'ADMIN' || u.role === SECTION[modul] + '_MGR'; }
/* Manager bagian: boleh semua. Staf: hanya jika dia PIC yang ditunjuk (atau pekerjaan belum didisposisikan). */
function canWork_(u, modul, rec) {
  if (isSectionMgr_(u, modul)) return true;
  if (VERIF_MODS[modul] && rec.verif_status === 'Submitted') return false;   // menunggu verifikasi manager
  const pf = PIC_FIELD[modul]; if (!pf) return true;
  return !rec[pf] || rec[pf] === u.nama;
}
function verifLog_(u, m, rec, aksi, note, ke) {
  insert_('VERIF', { id: id_('vrf'), modul: m, ref_id: rec.id, ppc_id: rec.ppc_id || '', judul: titleOf_(m, rec), dari: u.nama, kepada: rec[PIC_FIELD[m]] || '', aksi: aksi, catatan: note || '', ke_bagian: ke || '', ts: nowStr_() });
}
function titleOf_(modul, rec) { return modul === 'ops' ? rec.judul : rec.nama_project; }
function need_(u, ent, mode) { if (!can_(u, ent, mode)) throw new Error('You do not have permission to do this.'); }
function needAdmin_(u) { if (u.role !== 'ADMIN') throw new Error('Only an administrator can do this.'); }

/* ================= VALIDASI & TURUNAN DATA PER ENTITAS ================= */
const HOOK = {
  ppc: function (u, r, o) {
    req_(r, ['nama_project', 'dinas', 'tgl_masuk', 'tujuan']);
    if (r.tgl_target && r.tgl_target < r.tgl_masuk) throw new Error('The target date cannot be before the incoming letter date.');
    if (!o) r.no_dokumen = nextNo_('PPC', false);
    r.status = r.status || 'Baru';
    if (FORWARD_TO.indexOf(r.tujuan) < 0 && !(o && o.tujuan === r.tujuan)) throw new Error('Choose a valid "Forward to" destination.');
    if (o && o.tujuan !== r.tujuan && !isSectionMgr_(u, 'ppc')) throw new Error('Only the PPC manager can change "Forward to". Ask your manager to re-forward this request.');
    if (!o || o.tujuan !== r.tujuan) {     // tujuan baru atau berubah: menunggu keputusan manager bagian penerima
      r.terima_status = DEST_SECTION[r.tujuan] ? 'Pending' : 'Accepted';
      r.terima_oleh = DEST_SECTION[r.tujuan] ? '' : u.nama; r.terima_ts = DEST_SECTION[r.tujuan] ? '' : nowStr_();
      r.terima_catatan = DEST_SECTION[r.tujuan] ? '' : 'No acceptance needed (handled outside these modules)';
    }
  },
  eng: function (u, r, o) {
    req_(r, ['ppc_id', 'engineer', 'tgl_start', 'tgl_finish']);
    const p = byId_('PPC', r.ppc_id); if (!p) throw new Error('PPC request not found.');
    if (['Engineering', 'Customize'].indexOf(p.tujuan) < 0) throw new Error('This PPC request is not destined for Engineering/Customize.');
    if ((!o || o.ppc_id !== r.ppc_id) && !accepted_(p)) throw new Error('Engineering has not accepted this request yet. The Engineering manager must accept it first.');
    if (r.tgl_finish < r.tgl_start) throw new Error('The finish date cannot be before the start date.');
    r.nama_project = p.nama_project;
    const S = getSettings_();
    if (!r.no_tender) { let n, i = 0; do { n = nextNo_(S.kode_tender, true); i++; } while (readAll_('ENG').some(function (x) { return x.no_tender === n; }) && i < 50); r.no_tender = n; }
    if (readAll_('ENG').some(function (x) { return x.no_tender === r.no_tender && x.id !== r.id; })) throw new Error('This tender document number is already in use.');
    r.hari_kerja = workdays_(r.tgl_start, r.tgl_finish);
    r.status = r.status || 'Belum Mulai'; r.progress = r.progress || '0';
    if (r.status === 'Selesai' && Number(r.progress) < 100) {
      r.progress = '100';
      if (o) insert_('PROGRESS', { id: id_('prg'), modul: 'eng', ref_id: r.id, ppc_id: r.ppc_id, tanggal: today_(), persen: '100', deskripsi: 'Status changed to Completed', catatan: '', by: u.nama, ts: nowStr_(), tahapan: '' });
    }
    if (!o && p.status === 'Baru') update_('PPC', p.id, { status: 'Diteruskan', updated_at: nowStr_() });
  },
  proc: function (u, r, o) {
    req_(r, ['procurement_pic', 'tgl_tender', 'vendor_diundang']);
    if (r.eng_id) {
      const e = byId_('ENG', r.eng_id); if (!e) throw new Error('Engineering tender document not found.');
      if (e.ho_to === 'PROCUREMENT' && e.ho_status !== 'Accepted' && (!o || o.eng_id !== r.eng_id)) throw new Error('Procurement has not accepted the handover of this tender document yet. The Procurement manager must accept it in the Manager Inbox.');
      if (!o && e.status !== 'Selesai') throw new Error('The Engineering tender document is not Completed yet.');
      r.ppc_id = e.ppc_id; r.nama_project = e.nama_project; r.no_tender = e.no_tender;
    } else {                                // permohonan yang langsung di-forward ke Procurement (tanpa dokumen tender Engineering)
      req_(r, ['ppc_id']);
      const pp = byId_('PPC', r.ppc_id); if (!pp) throw new Error('PPC request not found.');
      if (pp.tujuan !== 'Procurement') throw new Error('This PPC request is not forwarded to Procurement. Choose a completed Engineering tender document instead.');
      if ((!o || o.ppc_id !== r.ppc_id) && !accepted_(pp)) throw new Error('Procurement has not accepted this request yet. The Procurement manager must accept it first.');
      r.eng_id = ''; r.nama_project = pp.nama_project; r.no_tender = 'Direct · ' + pp.no_dokumen;
      if (!o && pp.status === 'Baru') update_('PPC', pp.id, { status: 'Diteruskan', updated_at: nowStr_() });
    }
    const ids = r.vendor_diundang.split(',').filter(Boolean), oldIds = o ? (o.vendor_diundang || '').split(',') : [];
    const perf = vendorPerf_(), vendors = readAll_('Vendors');
    ids.forEach(function (id) {
      const v = vendors.find(function (x) { return x.id === id; }); if (!v) throw new Error('Unknown vendor.');
      const pf = perf.find(function (x) { return x.id === id; });
      if (u.role !== 'ADMIN' && oldIds.indexOf(id) < 0 && pf && pf.status === 'TIDAK LAYAK')
        throw new Error('Vendor "' + v.nama + '" is rated Not Eligible based on past reviews. Please contact an administrator for an exception.');
    });
    if (r.pemenang && ids.indexOf(r.pemenang) < 0) throw new Error('The winner must be one of the invited vendors.');
    if (r.pemenang) { req_(r, ['nilai_po', 'no_po']); if (r.status !== 'Batal') r.status = 'PO Terbit'; }
    r.status = r.status || 'Persiapan'; r.progress = r.progress || '0';
    if (o && o.nilai_po !== r.nilai_po) {
      readAll_('PAY').filter(function (x) { return x.proc_id === r.id && x.status !== 'Dibayar'; }).forEach(function (x) {
        update_('PAY', x.id, { nilai: String(Math.round(Number(r.nilai_po || 0) * Number(x.persen) / 100)) });
      });
    }
  },
  prj: function (u, r, o) {
    req_(r, ['inspector']);
    if (r.proc_id) {
      const p = byId_('PROC', r.proc_id); if (!p) throw new Error('Procurement record not found.');
      if (p.ho_to === 'PROJECT' && p.ho_status !== 'Accepted' && (!o || o.proc_id !== r.proc_id)) throw new Error('Project has not accepted the handover of this PO yet. The Project manager must accept it in the Manager Inbox.');
      if (!p.pemenang) throw new Error('This procurement has no winner/PO yet.');
      r.ppc_id = p.ppc_id; r.eng_id = p.eng_id; r.nama_project = p.nama_project; r.no_po = p.no_po; r.vendor = p.pemenang;
    } else {                                // permohonan yang langsung di-forward ke Project (tanpa tender)
      req_(r, ['ppc_id', 'vendor']);
      const pp = byId_('PPC', r.ppc_id); if (!pp) throw new Error('PPC request not found.');
      if (pp.tujuan !== 'Project') throw new Error('This PPC request is not forwarded to Project. Choose a PO from Procurement instead.');
      if ((!o || o.ppc_id !== r.ppc_id) && !accepted_(pp)) throw new Error('Project has not accepted this request yet. The Project manager must accept it first.');
      if (!byId_('Vendors', r.vendor)) throw new Error('Unknown vendor.');
      r.eng_id = ''; r.proc_id = ''; r.nama_project = pp.nama_project;
      if (!o && pp.status === 'Baru') update_('PPC', pp.id, { status: 'Diteruskan', updated_at: nowStr_() });
    }
    if (r.tgl_target && r.tgl_mulai && r.tgl_target < r.tgl_mulai) throw new Error('The target date cannot be before the start date.');
    r.garansi_akhir = r.tgl_serah_terima && r.garansi_bulan ? addMonths_(r.tgl_serah_terima, r.garansi_bulan) : '';
    r.status = r.status || 'Persiapan'; r.progress = r.progress || '0';
    if (r.tgl_serah_terima && ['Serah Terima', 'Garansi'].indexOf(r.status) < 0) r.status = 'Serah Terima';
    else if (r.tgl_selesai && ['Persiapan', 'Berjalan'].indexOf(r.status) >= 0) r.status = 'Selesai';
    if (r.tgl_selesai) r.progress = '100';
  },
  pay: function (u, r, o) {
    r.jenis = r.jenis === 'Retensi' ? 'Retensi' : 'Progress';
    if (r.jenis === 'Retensi') r.trigger = '100';
    req_(r, ['proc_id', 'termin', 'persen', 'trigger']);
    const p = byId_('PROC', r.proc_id); if (!p) throw new Error('Tender record not found.');
    if (!p.pemenang || !Number(p.nilai_po)) throw new Error('Set the winning vendor and PO value first.');
    const pc = Number(r.persen), tg = Number(r.trigger);
    if (isNaN(pc) || pc <= 0 || pc > 100) throw new Error('The term percentage must be above 0 and at most 100.');
    if (isNaN(tg) || tg < 0 || tg > 100) throw new Error('Required progress must be between 0 and 100.');
    const others = readAll_('PAY').filter(function (x) { return x.proc_id === r.proc_id && x.id !== r.id; }).reduce(function (t, x) { return t + Number(x.persen); }, 0);
    if (others + pc > 100.0001) throw new Error('Total term percentage would exceed 100% (already used: ' + others + '%).');
    r.persen = String(pc); r.trigger = String(tg); r.ppc_id = p.ppc_id; r.nama_project = p.nama_project;
    r.nilai = String(Math.round(Number(p.nilai_po) * pc / 100));
    r.status = r.status || 'Belum Dibayar';
    if (r.status !== 'Belum Dibayar' && u.role !== 'ADMIN') {
      const rd = payReady_(r, lastPrj_(r.proc_id));
      if (!rd.ok) throw new Error('This term cannot be requested or paid yet. ' + rd.why + '.');
    }
    if (r.status === 'Diajukan' && !r.tgl_ajuan) r.tgl_ajuan = today_();
    if (r.status === 'Dibayar') { if (!r.tgl_bayar) throw new Error('Enter the paid date.'); if (!r.tgl_ajuan) r.tgl_ajuan = r.tgl_bayar; }
    if (r.status === 'Belum Dibayar') r.tgl_bayar = '';
  },
  ops: function (u, r, o) {
    req_(r, ['judul', 'pic', 'tgl_target']);
    if (r.ppc_id) {
      const p = byId_('PPC', r.ppc_id); if (!p) throw new Error('PPC request not found.');
      if (['Operations', 'Operasional'].indexOf(p.tujuan) < 0) throw new Error('This PPC request is not destined for Operations.');
      if ((!o || o.ppc_id !== r.ppc_id) && !accepted_(p)) throw new Error('Operations has not accepted this request yet. The Operation manager must accept it first.');
      r.nama_project = p.nama_project;
      if (!o && p.status === 'Baru') update_('PPC', p.id, { status: 'Diteruskan', updated_at: nowStr_() });
    } else r.nama_project = '';
    if (r.tgl_mulai && r.tgl_target < r.tgl_mulai) throw new Error('The target date cannot be before the start date.');
    r.prioritas = ['Low', 'Medium', 'High'].indexOf(r.prioritas) >= 0 ? r.prioritas : 'Medium';
    r.status = r.status || 'Not started'; r.progress = r.progress || '0';
    if (r.status === 'Done') {
      if (Number(r.progress) < 100) {
        r.progress = '100';
        if (o) insert_('PROGRESS', { id: id_('prg'), modul: 'ops', ref_id: r.id, ppc_id: r.ppc_id, tanggal: today_(), persen: '100', deskripsi: 'Status changed to Completed', catatan: '', by: u.nama, ts: nowStr_(), tahapan: '' });
      }
      if (!r.tgl_selesai) r.tgl_selesai = today_();
    }
  },
  insp: function (u, r, o) {
    req_(r, ['tanggal', 'lokasi', 'inspector', 'hasil']);
    if (['Conforming', 'Minor findings', 'Major findings'].indexOf(r.hasil) < 0) throw new Error('Invalid inspection result.');
    r.ops_id = r.ops_id || ''; r.ppc_id = ''; r.ref = '';
    if (r.ops_id) { const t = byId_('OPS', r.ops_id); if (!t) throw new Error('Work order not found.'); r.ppc_id = t.ppc_id; r.ref = t.judul; }
    if (r.hasil !== 'Conforming' && !String(r.temuan || '').trim()) throw new Error('Describe the findings for this inspection result.');
    r.tl_status = r.hasil === 'Conforming' ? '' : (r.tl_status || 'Open');
    if (r.hasil === 'Conforming') r.tl_target = '';
  },
  offers: function (u, r, o) {
    req_(r, ['proc_id', 'vendor']);
    const p = byId_('PROC', r.proc_id); if (!p) throw new Error('Procurement record not found.');
    if (p.vendor_diundang.split(',').indexOf(r.vendor) < 0) throw new Error('This vendor is not on the invitation list for this tender.');
    if (!o && readAll_('OFFERS').some(function (x) { return x.proc_id === r.proc_id && x.vendor === r.vendor; })) throw new Error('A bid from this vendor is already recorded. Edit the existing one.');
    r.ppc_id = p.ppc_id; r.status = r.status || 'Menawar';
  },
  evals: function (u, r, o) {
    req_(r, ['prj_id', 'tanggal']);
    const p = byId_('PRJ', r.prj_id); if (!p) throw new Error('Project not found.');
    r.ppc_id = p.ppc_id; r.nama_project = p.nama_project; r.vendor = p.vendor;
    const sc = score_(r, getSettings_());
    if (sc.tot == null) throw new Error('Rate at least one aspect.');
    r.skor_teknis = sc.T == null ? '' : sc.T; r.skor_nonteknis = sc.N == null ? '' : sc.N; r.skor_total = sc.tot;
  },
  vendors: function (u, r, o) {
    req_(r, ['nama']); r.aktif = r.aktif === 'N' ? 'N' : 'Y';
    if (readAll_('Vendors').some(function (x) { return x.nama.toLowerCase() === r.nama.toLowerCase() && x.id !== r.id; })) throw new Error('A vendor with this name already exists.');
  },
  users: function (u, r, o) {
    req_(r, ['username', 'nama', 'role']);
    r.username = r.username.trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,30}$/.test(r.username)) throw new Error('Username must be 3–30 characters: letters, numbers, dot, dash or underscore.');
    if (ROLES.indexOf(r.role) < 0) throw new Error('Invalid role.');
    if (readAll_('Users').some(function (x) { return x.username === r.username && x.id !== r.id; })) throw new Error('This username is already taken.');
    r.aktif = r.aktif === 'N' ? 'N' : 'Y';
    if (o && o.id === u.id && (r.role !== o.role || r.aktif !== 'Y')) throw new Error('You cannot change your own role or status.');
    if (!o && (!r.__pw || r.__pw.length < 6)) throw new Error('Password must be at least 6 characters.');
    if (r.__pw) {
      if (r.__pw.length < 6) throw new Error('Password must be at least 6 characters.');
      r.salt = Utilities.getUuid(); r.hash = hash_(r.salt, r.__pw);
    }
    delete r.__pw;
  },
  master: function (u, r, o) {
    req_(r, ['kategori', 'nilai']);
    r.kategori = String(r.kategori).replace(/\s+/g, ' ').trim().slice(0, 40);
    r.nilai = String(r.nilai).trim();
    const known = Object.keys(MASTER_DEF).concat(['Dinas', 'PIC'], readAll_('Master').map(function (x) { return x.kategori; }));
    const hit = known.find(function (c) { return c.toLowerCase() === r.kategori.toLowerCase(); });
    if (hit) r.kategori = hit;
    if (r.kategori === 'PIC') req_(r, ['parent']); else r.parent = '';
    if (/^Tahapan/.test(r.kategori) && r.bobot !== '' && r.bobot != null) {
      const b = Number(r.bobot);
      if (isNaN(b) || b <= 0 || b > 100) throw new Error('Weight must be above 0 and at most 100.');
      r.bobot = String(b);
    } else r.bobot = '';
    if (readAll_('Master').some(function (x) { return x.kategori === r.kategori && x.nilai.toLowerCase() === r.nilai.toLowerCase() && x.parent === r.parent && x.id !== r.id; })) throw new Error('The same entry already exists in this category.');
  },
  holidays: function (u, r) { req_(r, ['tanggal']); }
};

/* ================= HANDLER ================= */
const H = {
  login: function (u, a) {
    const name = String(a.username || '').trim().toLowerCase(), cache = CacheService.getScriptCache();
    const fk = 'fail_' + name, fails = Number(cache.get(fk) || 0);
    if (fails >= 5) throw new Error('Too many failed attempts. Please try again in 10 minutes.');
    const user = readAll_('Users').find(function (x) { return x.username === name; });
    if (!user || user.aktif !== 'Y' || hash_(user.salt, String(a.password || '')) !== user.hash) {
      cache.put(fk, String(fails + 1), 600); throw new Error('Incorrect username or password.');
    }
    cache.remove(fk);
    const token = Utilities.getUuid() + Utilities.getUuid();
    const sess = { id: user.id, username: user.username, nama: user.nama, role: user.role };
    cache.put('s_' + token, JSON.stringify(sess), SESSION_SEC);
    log_(sess, 'login', 'auth', user.id);
    return { token: token, user: sess };
  },

  bootstrap: function (u, a) {
    if (getSettings_().lang_en !== '1') migrateEn_();
    const perms = {}; Object.keys(ENT).forEach(function (k) { perms[k] = { read: can_(u, k, 'read'), write: can_(u, k, 'write') }; });
    const out = { user: u, refs: H.refs(u), status: STATUS, doccat: DOCCAT, perms: perms };
    if (a && a.dash) out.dash = H.dashboard(u);
    return out;
  },

  refs: function (u) {
    const D = dataset_(), S = getSettings_(); if (u.role !== 'ADMIN') delete S.root_folder_id;
    const master = {}; readAll_('Master').forEach(function (m) { (master[m.kategori] = master[m.kategori] || []).push({ nilai: m.nilai, parent: m.parent, bobot: m.bobot }); });
    Object.keys(MASTER_DEF).forEach(function (c) { if (!master[c]) master[c] = MASTER_DEF[c].map(function (v, i) { return { nilai: v, parent: '', bobot: STAGE_W[c] ? String(STAGE_W[c][i]) : '' }; }); });
    const users = { PPC: [], ENGINEERING: [], PROCUREMENT: [], PROJECT: [], OPERATION: [] };
    readAll_('Users').filter(function (x) { return x.aktif === 'Y'; }).forEach(function (x) {
      Object.keys(users).forEach(function (r) { if (x.role === r || x.role === r + '_MGR' || x.role === 'ADMIN') users[r].push(x.nama); });
    });
    return {
      ppc: D.PPC.map(function (x) { return { id: x.id, no: x.no_dokumen, nama: x.nama_project, tujuan: x.tujuan, status: x.status, terima: x.terima_status }; }),
      eng: D.ENG.map(function (x) { return { id: x.id, ppc_id: x.ppc_id, no: x.no_tender, nama: x.nama_project, status: x.status }; }),
      proc: D.PROC.map(function (x) { return { id: x.id, ppc_id: x.ppc_id, eng_id: x.eng_id, no: x.no_po || x.no_tender, nama: x.nama_project, status: x.status, pemenang: x.pemenang, vendor_diundang: x.vendor_diundang, tf_start: x.tf_start, tf_finish: x.tf_finish, nilai_po: x.nilai_po, no_po: x.no_po }; }),
      prj: D.PRJ.map(function (x) { return { id: x.id, no: x.no_po, nama: x.nama_project, status: x.status, vendor: x.vendor }; }),
      ops: D.OPS.map(function (x) { return { id: x.id, no: '', nama: x.judul, status: x.status }; }),
      vendors: vendorPerf_().map(function (v) { const c = Object.assign({}, v); delete c.aspects; return c; }),
      users: users, master: master, masterCats: Object.keys(master).sort(), holidays: Object.keys(holMap_()), settings: S
    };
  },

  list: function (u, a) {
    need_(u, a.ent, 'read');
    let rows = readAll_(ENT[a.ent].sheet);
    if (a.filter) rows = rows.filter(function (r) { return Object.keys(a.filter).every(function (f) { return r[f] === a.filter[f]; }); });
    if (a.ent === 'users') rows = rows.map(function (r) { const c = Object.assign({}, r); delete c.salt; delete c.hash; return c; });
    return rows;
  },

  save: function (u, a) {
    const k = a.ent; if (!ENT[k]) throw new Error('Unknown entity.'); need_(u, k, 'write');
    return withLock_(function () {
      const sheet = ENT[k].sheet, cols = SHEETS[sheet], d = a.data || {};
      const old = d.id ? byId_(sheet, d.id) : null;
      if (d.id && !old) throw new Error('Record not found.');
      const row = Object.assign({}, old || {});
      const sys = ['id', 'created_by', 'created_at', 'updated_at', 'progress', 'salt', 'hash', 'verif_status', 'verif_by', 'verif_ts', 'verif_note', 'ho_to', 'ho_status', 'ho_by', 'ho_ts', 'ho_note'];
      cols.forEach(function (c) { if (sys.indexOf(c) < 0 && d[c] !== undefined) row[c] = typeof d[c] === 'string' ? d[c].trim() : d[c]; });
      if (PIC_FIELD[k] && !isSectionMgr_(u, k)) {   // staf tidak boleh mengganti PIC; hanya manager yang mendisposisikan
        const pf = PIC_FIELD[k];
        if (old) { if (VERIF_MODS[k] && old.verif_status === 'Submitted') throw new Error('This item is waiting for manager verification and cannot be edited.'); if (old[pf] && old[pf] !== u.nama) throw new Error('Only the assigned PIC or a manager can edit this record.'); row[pf] = old[pf] || u.nama; }
        else row[pf] = u.nama;
      }
      if (k === 'users') row.__pw = d.password ? String(d.password) : '';
      HOOK[k](u, row, old);
      let autoLog = false;
      if (VERIF_MODS[k]) {
        if (!old) row.verif_status = row.verif_status || 'Working';
        const doneNow = COMPLETE[k].indexOf(row.status) >= 0 && !(old && old.status === row.status);
        if (!isSectionMgr_(u, k) && doneNow) {          // staf tidak bisa menyatakan selesai sendiri -> otomatis dikirim untuk verifikasi
          row.status = DOWN[k]; row.verif_status = 'Submitted'; row.verif_by = u.nama; row.verif_ts = nowStr_();
          row.verif_note = 'Submitted automatically: completion needs manager approval'; autoLog = true;
        } else if (isSectionMgr_(u, k) && doneNow) { row.verif_status = 'Approved'; row.verif_by = u.nama; row.verif_ts = nowStr_(); }
      }
      const now = nowStr_();
      if (!old) { row.id = id_(k); row.created_by = u.nama; row.created_at = now; row.updated_at = now; insert_(sheet, row); }
      else { row.updated_at = now; update_(sheet, row.id, row); }
      log_(u, old ? 'ubah' : 'tambah', k, row.id);
      if (autoLog) verifLog_(u, k, row, 'Submitted', row.verif_note);
      if (k === 'ppc' && (!old || old.tujuan !== row.tujuan)) routeLog_(u, row, old ? 'Re-forwarded' : 'Forwarded', '');
      if (PIC_FIELD[k] && row[PIC_FIELD[k]] && (!old || old[PIC_FIELD[k]] !== row[PIC_FIELD[k]]) && isSectionMgr_(u, k))
        insert_('DISPO', { id: id_('dsp'), modul: k, ref_id: row.id, ppc_id: k === 'ppc' ? row.id : (row.ppc_id || ''), judul: titleOf_(k, row), dari: u.nama, kepada: row[PIC_FIELD[k]], instruksi: 'Assigned from the record form', due: '', ts: now });
      const out = Object.assign({}, row); delete out.salt; delete out.hash; delete out.__pw;
      return out;
    });
  },

  remove: function (u, a) {
    const k = a.ent; if (!ENT[k]) throw new Error('Unknown entity.');
    if (['ppc', 'eng', 'proc', 'prj', 'ops', 'insp', 'users'].indexOf(k) >= 0) needAdmin_(u); else need_(u, k, 'write');
    if (k === 'vendors') throw new Error('Vendors cannot be deleted so that review history is preserved. Set the status to Inactive instead.');
    const trash = [];
    withLock_(function () {
      const sheet = ENT[k].sheet, rec = byId_(sheet, a.id); if (!rec) throw new Error('Record not found.');
      if (k === 'users' && rec.id === u.id) throw new Error('You cannot delete your own account.');
      (CHILD[k] || []).forEach(function (c) {
        if (readAll_(c[0]).some(function (r) { return r[c[1]] === rec.id; })) throw new Error('There is still dependent data in ' + c[0] + '. Delete the dependent records first.');
      });
      deleteWhere_('PROGRESS', function (r) { return r.ref_id === rec.id; });
      deleteWhere_('DOCS', function (r) { return r.ref_id === rec.id; }).forEach(function (d) { trash.push(d.file_id); });
      deleteWhere_(sheet, function (r) { return r[SHEETS[sheet][0]] === rec.id; });
      log_(u, 'hapus', k, rec.id);
    });
    trash.forEach(function (id) { try { DriveApp.getFileById(id).setTrashed(true); } catch (e) {} });
    return true;
  },

  peekNo: function (u, a) { return nextNo_(getSettings_().kode_tender, true, false); },

  newRevision: function (u, a) {
    need_(u, 'eng', 'write');
    return withLock_(function () {
      const r = byId_('ENG', a.id); if (!r) throw new Error('Record not found.');
      if (!canWork_(u, 'eng', r)) throw new Error('You cannot update this item right now: it is assigned to someone else, or it is waiting for manager verification.');
      let n = r.no_tender.replace(/Rev\.(\d+)\s*$/i, function (m, x) { return 'Rev.' + (Number(x) + 1); });
      if (n === r.no_tender) n += '/Rev.1';
      update_('ENG', r.id, { no_tender: n, updated_at: nowStr_() });
      insert_('PROGRESS', { id: id_('prg'), modul: 'eng', ref_id: r.id, ppc_id: r.ppc_id, tanggal: today_(), persen: r.progress || '0', deskripsi: 'Tender document revised → ' + n, catatan: '', by: u.nama, ts: nowStr_() });
      log_(u, 'revisi', 'eng', r.id);
      return n;
    });
  },

  /* ---- Progress ---- */
  progressList: function (u, a) {
    if (['eng', 'proc', 'prj', 'ops'].indexOf(a.modul) < 0) throw new Error('Invalid module.');
    need_(u, a.modul, 'read');
    return readAll_('PROGRESS').filter(function (x) { return x.modul === a.modul && x.ref_id === a.ref_id; })
      .sort(function (x, y) { return (y.tanggal + y.ts).localeCompare(x.tanggal + x.ts); });
  },
  progressAdd: function (u, a) {
    if (['eng', 'proc', 'prj', 'ops'].indexOf(a.modul) < 0) throw new Error('Invalid module.');
    need_(u, a.modul, 'write');
    return withLock_(function () {
      const sheet = ENT[a.modul].sheet, rec = byId_(sheet, a.ref_id); if (!rec) throw new Error('Record not found.');
      if (!canWork_(u, a.modul, rec)) throw new Error('You cannot update this item right now: it is assigned to someone else, or it is waiting for manager verification.');
      req_(a, ['tanggal', 'deskripsi']);
      const p = Number(a.persen); if (isNaN(p) || p < 0 || p > 100) throw new Error('Progress must be between 0 and 100.');
      insert_('PROGRESS', { id: id_('prg'), modul: a.modul, ref_id: rec.id, ppc_id: rec.ppc_id, tanggal: a.tanggal, persen: String(p), deskripsi: a.deskripsi, catatan: a.catatan || '', by: u.nama, ts: nowStr_(), tahapan: String(a.tahapan || '').slice(0, 80) });
      const stf = !isSectionMgr_(u, a.modul), nowT = nowStr_(), patch = { progress: String(p), updated_at: nowT };
      if (['Belum Mulai', 'Persiapan'].indexOf(rec.status) >= 0 && p > 0) patch.status = a.modul === 'eng' ? 'Proses' : (a.modul === 'prj' ? 'Berjalan' : 'Tender Berjalan');
      if (a.modul === 'eng') {
        if (p >= 100 && rec.status !== 'Hold') patch.status = stf ? 'Review' : 'Selesai';
        else if (p < 100 && rec.status === 'Selesai' && !readAll_('PROC').some(function (x) { return x.eng_id === rec.id; })) patch.status = 'Proses';
      }
      if (a.modul === 'prj') {
        if (p >= 100 && ['Persiapan', 'Berjalan'].indexOf(rec.status) >= 0 && !stf) patch.status = 'Selesai';
        else if (p < 100 && rec.status === 'Selesai' && !rec.tgl_selesai) patch.status = 'Berjalan';
      }
      if (a.modul === 'ops') {
        if (p >= 100 && rec.status !== 'On hold') { if (!stf) { patch.status = 'Done'; if (!rec.tgl_selesai) patch.tgl_selesai = today_(); } else if (rec.status === 'Not started') patch.status = 'In progress'; }
        else if (p > 0 && rec.status === 'Not started') patch.status = 'In progress';
        else if (p < 100 && rec.status === 'Done') { patch.status = 'In progress'; patch.tgl_selesai = ''; }
      }
      let autoSub = false;
      if (VERIF_MODS[a.modul]) {
        if (p >= 100 && stf && rec.verif_status !== 'Submitted') { patch.verif_status = 'Submitted'; patch.verif_by = u.nama; patch.verif_ts = nowT; patch.verif_note = 'Progress reached 100%: submitted automatically for verification'; autoSub = true; }
        else if (p >= 100 && !stf) { patch.verif_status = 'Approved'; patch.verif_by = u.nama; patch.verif_ts = nowT; }
        else if (p < 100 && rec.verif_status && rec.verif_status !== 'Submitted') patch.verif_status = 'Working';
      }
      update_(sheet, rec.id, patch);
      if (autoSub) verifLog_(u, a.modul, rec, 'Submitted', patch.verif_note);
      log_(u, 'progress', a.modul, rec.id);
      return true;
    });
  },
  progressDelete: function (u, a) {
    return withLock_(function () {
      const pr = byId_('PROGRESS', a.id); if (!pr) throw new Error('Record not found.');
      need_(u, pr.modul, 'write');
      const rc = byId_(ENT[pr.modul].sheet, pr.ref_id); if (rc && !canWork_(u, pr.modul, rc)) throw new Error('You cannot update this item right now: it is assigned to someone else, or it is waiting for manager verification.');
      deleteWhere_('PROGRESS', function (r) { return r.id === a.id; });
      const rest = readAll_('PROGRESS').filter(function (x) { return x.ref_id === pr.ref_id; }).sort(function (x, y) { return (y.tanggal + y.ts).localeCompare(x.tanggal + x.ts); });
      update_(ENT[pr.modul].sheet, pr.ref_id, { progress: rest.length ? rest[0].persen : '0' });
      return true;
    });
  },

  /* ---- Dokumen (disimpan di Google Drive, diunduh lewat server agar tetap privat) ---- */
  docsList: function (u, a) {
    const m = a.modul; if (!DOCREAD[m]) throw new Error('Invalid module.');
    const rec = byId_(ENT[m].sheet, a.ref_id); if (!rec) throw new Error('Record not found.');
    const refs = [[m, rec.id]];
    if (m === 'prj') refs.push(['proc', rec.proc_id], ['eng', rec.eng_id], ['ppc', rec.ppc_id]);
    else if (m === 'proc') refs.push(['eng', rec.eng_id], ['ppc', rec.ppc_id]);
    else if (m === 'eng') refs.push(['ppc', rec.ppc_id]);
    else if (m === 'ops') refs.push(['ppc', rec.ppc_id]);
    else if (m === 'insp') refs.push(['ops', rec.ops_id], ['ppc', rec.ppc_id]);
    const all = readAll_('DOCS');
    const out = [];
    refs.forEach(function (rf, i) {
      if (!rf[1]) return;
      if (u.role !== 'ADMIN' && DOCREAD[rf[0]].indexOf(baseRole_(u.role)) < 0) return;
      all.filter(function (d) { return d.modul === rf[0] && d.ref_id === rf[1]; }).forEach(function (d) { out.push(Object.assign({ own: i === 0 }, d)); });
    });
    return out.map(function (d) { const c = Object.assign({}, d); delete c.file_id; return c; })
      .sort(function (x, y) { return y.ts.localeCompare(x.ts); });
  },
  docUpload: function (u, a) {
    const m = a.modul; if (!DOCREAD[m]) throw new Error('Invalid module.');
    need_(u, m, 'write');
    if (docCats_(m).indexOf(a.kategori) < 0) throw new Error('Invalid document category.');
    if (!a.b64 || !a.name) throw new Error('The file is empty.');
    if (a.b64.length * 3 / 4 > MAX_UPLOAD) throw new Error('The file is larger than 10 MB.');
    // Proses berat (decode + simpan ke Drive) dilakukan TANPA mengunci data; kunci hanya untuk menulis baris.
    const rec = byId_(ENT[m].sheet, a.ref_id); if (!rec) throw new Error('Record not found.');
    if (PIC_FIELD[m] && !canWork_(u, m, rec)) throw new Error('You cannot update this item right now: it is assigned to someone else, or it is waiting for manager verification.');
    const ppcId = m === 'ppc' ? rec.id : rec.ppc_id;
    const name = String(a.name).replace(/[\\\/:*?"<>|]/g, '_').slice(0, 120);
    const blob = Utilities.newBlob(Utilities.base64Decode(a.b64), a.mime || 'application/octet-stream', name);
    const folder = withLock_(function () { return folderFor_(ppcId, rec.judul || rec.ref || ''); });
    const f = folder.createFile(blob);
    const row = { id: id_('doc'), modul: m, ref_id: rec.id, ppc_id: ppcId, kategori: a.kategori, nama_file: name, file_id: f.getId(), mime: blob.getContentType(), size: String(blob.getBytes().length), by: u.nama, ts: nowStr_() };
    withLock_(function () { insert_('DOCS', row); });
    log_(u, 'upload', m, rec.id);
    return true;
  },
  docDownload: function (u, a) {
    const d = byId_('DOCS', a.id); if (!d) throw new Error('Document not found.');
    if (u.role !== 'ADMIN' && DOCREAD[d.modul].indexOf(baseRole_(u.role)) < 0) throw new Error('You are not allowed to open this document.');
    const blob = DriveApp.getFileById(d.file_id).getBlob();
    return { name: d.nama_file, mime: d.mime, b64: Utilities.base64Encode(blob.getBytes()) };
  },
  docDelete: function (u, a) {
    const d = byId_('DOCS', a.id); if (!d) throw new Error('Document not found.');
    need_(u, d.modul, 'write');
    const rec0 = ENT[d.modul] ? byId_(ENT[d.modul].sheet, d.ref_id) : null;
    if (rec0 && PIC_FIELD[d.modul] && !canWork_(u, d.modul, rec0)) throw new Error('You cannot update this item right now: it is assigned to someone else, or it is waiting for manager verification.');
    withLock_(function () { deleteWhere_('DOCS', function (r) { return r.id === a.id; }); });
    try { DriveApp.getFileById(d.file_id).setTrashed(true); } catch (e) {}
    log_(u, 'hapus-dokumen', d.modul, d.ref_id);
    return true;
  },

  /* ---- Alur project & pencarian ---- */
  chain: function (u, a) {
    const D = dataset_(), p = D.PPC.find(function (x) { return x.id === a.ppc_id; });
    if (!p) throw new Error('Request not found.');
    return chainOf_(p, D);
  },
  search: function (u, a) {
    const q = String(a.q || '').trim().toLowerCase(), D = dataset_();
    const vn = function (id) { const v = D.Vendors.find(function (x) { return x.id === id; }); return v ? v.nama : ''; };
    let list = D.PPC.slice().sort(function (x, y) { return (y.created_at || '').localeCompare(x.created_at || ''); });
    if (q) {
      list = list.filter(function (p) {
        const eng = D.ENG.filter(function (x) { return x.ppc_id === p.id; }), proc = D.PROC.filter(function (x) { return x.ppc_id === p.id; }), prj = D.PRJ.filter(function (x) { return x.ppc_id === p.id; });
        const hay = [p.nama_project, p.no_dokumen, p.no_surat, p.dinas, p.pic_dinas]
          .concat(eng.reduce(function (s, e) { return s.concat([e.nama_project, e.no_tender, e.engineer]); }, []))
          .concat(proc.reduce(function (s, x) { return s.concat([x.no_po, x.procurement_pic, vn(x.pemenang)], (x.vendor_diundang || '').split(',').map(vn)); }, []))
          .concat(prj.reduce(function (s, x) { return s.concat([x.no_po, x.inspector, vn(x.vendor)]); }, []))
          .join(' ').toLowerCase();
        return q.split(/\s+/).every(function (t) { return hay.indexOf(t) >= 0; });
      });
    }
    return list.slice(0, 25).map(function (p) { return chainOf_(p, D); });
  },

  /* ---- Laporan ringkasan per project (data untuk pratinjau / cetak PDF) ---- */
  report: function (u, a) {
    const D = dataset_(), p = D.PPC.find(function (x) { return x.id === a.ppc_id; });
    if (!p) throw new Error('Project not found.');
    const ch = chainOf_(p, D), id = p.id, canEv = can_(u, 'evals', 'read'), canPay = can_(u, 'pay', 'read');
    const prog = D.PROGRESS.filter(function (x) { return x.ppc_id === id; }).sort(function (x, y) { return (x.tanggal + x.ts).localeCompare(y.tanggal + y.ts); });
    const evals = D.EVALS.filter(function (x) { return x.ppc_id === id; }).map(function (e) {
      return canEv ? e : { id: e.id, prj_id: e.prj_id, vendor: e.vendor, tanggal: e.tanggal, skor_teknis: e.skor_teknis, skor_nonteknis: e.skor_nonteknis, skor_total: e.skor_total };
    });
    const pay = canPay ? readAll_('PAY').filter(function (x) { return x.ppc_id === id; }).sort(function (x, y) { return Number(x.trigger) - Number(y.trigger); }) : [];
    const docs = {}; readAll_('DOCS').filter(function (x) { return x.ppc_id === id; }).forEach(function (d) { docs[d.modul] = (docs[d.modul] || 0) + 1; });
    const vids = {};
    ch.proc.forEach(function (pr) { (pr.vendor_diundang || '').split(',').forEach(function (v) { if (v) vids[v] = 1; }); if (pr.pemenang) vids[pr.pemenang] = 1; });
    ch.prj.forEach(function (x) { if (x.vendor) vids[x.vendor] = 1; });
    const vend = vendorPerf_().filter(function (v) { return vids[v.id]; }).map(function (v) { return { id: v.id, nama: v.nama, kategori: v.kategori, n: v.n, teknis: v.teknis, nonteknis: v.nonteknis, total: v.total, status: v.status }; });
    const S = getSettings_();
    return { ops: D.OPS.filter(function (x) { return x.ppc_id === id; }), insp: D.INSP.filter(function (x) { return x.ppc_id === id; }),
      ppc: ch.ppc, eng: ch.eng, proc: ch.proc, prj: ch.prj, progress: prog, evals: evals, pay: pay, docs: docs, vend: vend, canPay: canPay, canEv: canEv,
      settings: { bobot_teknis: S.bobot_teknis, bobot_nonteknis: S.bobot_nonteknis, ambang_layak: S.ambang_layak, app_title: S.app_title }, by: u.nama, at: nowStr_() };
  },

  /* ---- Dashboard ---- */
  dashboard: function (u) {
    const D = dataset_(), t = today_();
    const cfg = {
      ppc: { tab: 'PPC', tgt: 'tgl_target', done: ['Diteruskan', 'Selesai', 'Dibatalkan'], pic: 'pic_dinas' },
      eng: { tab: 'ENG', tgt: 'tgl_finish', done: ['Selesai'], pic: 'engineer' },
      proc: { tab: 'PROC', tgt: null, done: ['PO Terbit', 'Batal'], pic: 'procurement_pic' },
      prj: { tab: 'PRJ', tgt: 'tgl_target', done: ['Selesai', 'Serah Terima', 'Garansi'], pic: 'inspector' },
      ops: { tab: 'OPS', tgt: 'tgl_target', done: ['Done'], pic: 'pic' }
    };
    const counts = {}, late = [], soon = [];
    Object.keys(cfg).forEach(function (k) {
      const c = cfg[k], rows = D[c.tab], by = {}; let act = 0, sum = 0;
      rows.forEach(function (r) {
        by[r.status] = (by[r.status] || 0) + 1;
        const isDone = c.done.indexOf(r.status) >= 0; if (!isDone) { act++; sum += Number(r.progress) || 0; }
        if (!isDone && c.tgt && r[c.tgt] && can_(u, k, 'read')) {
          const days = Math.round((pd_(r[c.tgt]) - pd_(t)) / 864e5);
          const it = { modul: k, id: r.id, nama: r.nama_project, target: r[c.tgt], status: r.status, pic: r[c.pic], days: days };
          if (days < 0) late.push(it); else if (days <= 7) soon.push(it);
        }
      });
      counts[k] = { total: rows.length, aktif: act, done: rows.length - act, by: by, avg: act ? Math.round(sum / act) : 0 };
    });
    late.sort(function (a, b) { return a.days - b.days; }); soon.sort(function (a, b) { return a.days - b.days; });
    const dis = readAll_('DISPO'), mine = [], teamMap = {};
    Object.keys(PIC_FIELD).forEach(function (k) {
      const c = cfg[k];
      D[c.tab].forEach(function (r) {
        if (c.done.indexOf(r.status) >= 0) return;
        const pic = r[PIC_FIELD[k]];
        if (pic && pic === u.nama && can_(u, k, 'read')) {
          const ds = dis.filter(function (x) { return x.modul === k && x.ref_id === r.id && x.kepada === u.nama; }).pop();
          mine.push({ modul: k, id: r.id, nama: titleOf_(k, r), target: c.tgt ? r[c.tgt] : '', status: r.status, progress: r.progress || '0', instruksi: ds ? ds.instruksi : '', dari: ds ? ds.dari : '', due: ds ? ds.due : '', verif: r.verif_status || '', vnote: r.verif_status === 'Returned' ? r.verif_note : '' });
        }
        if (isSectionMgr_(u, k)) {
          const key = k + '|' + (pic || ''), tm = teamMap[key] || (teamMap[key] = { modul: k, pic: pic || '', open: 0, sum: 0, late: 0 });
          tm.open++; tm.sum += Number(r.progress) || 0; if (c.tgt && r[c.tgt] && r[c.tgt] < t) tm.late++;
        }
      });
    });
    const team = Object.keys(teamMap).map(function (key) { const x = teamMap[key]; return { modul: x.modul, pic: x.pic, open: x.open, late: x.late, avg: x.open ? Math.round(x.sum / x.open) : 0 }; });
    let pay = null;
    if (can_(u, 'pay', 'read')) {
      const P = readAll_('PAY'), lp = function (pid) { return D.PRJ.filter(function (r) { return r.proc_id === pid; }).pop() || null; };
      const sum = function (l) { return l.reduce(function (t, x) { return t + Number(x.nilai || 0); }, 0); };
      const siap = P.filter(function (x) { return x.status === 'Belum Dibayar' && payReady_(x, lp(x.proc_id)).ok; });
      const dj = P.filter(function (x) { return x.status === 'Diajukan'; });
      pay = { siap: siap.length, nilaiSiap: sum(siap), diajukan: dj.length, nilaiDiajukan: sum(dj), dibayar: sum(P.filter(function (x) { return x.status === 'Dibayar'; })),
        items: siap.concat(dj).slice(0, 8).map(function (x) { return { proc_id: x.proc_id, nama: x.nama_project, termin: x.termin, nilai: x.nilai, status: x.status }; }) };
    }
    let insp = null;
    if (can_(u, 'insp', 'read')) {
      const open = D.INSP.filter(function (x) { return x.hasil !== 'Conforming' && x.tl_status !== 'Closed'; }).sort(function (a, b) { return (a.tl_target || '9999').localeCompare(b.tl_target || '9999'); });
      insp = { open: open.length, major: open.filter(function (x) { return x.hasil === 'Major findings'; }).length,
        items: open.slice(0, 8).map(function (x) { return { id: x.id, ref: x.ref || x.lokasi, lokasi: x.lokasi, hasil: x.hasil, tl_target: x.tl_target, tl_status: x.tl_status }; }) };
    }
    const vp = vendorPerf_();
    const rated = vp.filter(function (v) { return v.total != null; }).sort(function (a, b) { return b.total - a.total; });
    return {
      inc: incomingFor_(u), ver: verifyFor_(u), mine: mine.slice(0, 12), team: team, pay: pay, insp: insp, counts: counts, late: late.slice(0, 10), soon: soon.slice(0, 10),
      vend: { layak: vp.filter(function (v) { return v.status === 'LAYAK'; }).length, tidak: vp.filter(function (v) { return v.status === 'TIDAK LAYAK'; }).length, belum: vp.filter(function (v) { return v.status === 'BELUM'; }).length,
        top: rated.slice(0, 5).map(function (v) { return { id: v.id, nama: v.nama, total: v.total, status: v.status }; }),
        risk: rated.filter(function (v) { return v.status === 'TIDAK LAYAK'; }).slice(-5).map(function (v) { return { id: v.id, nama: v.nama, total: v.total, status: v.status }; }) }
    };
  },

  /* ---- Performa vendor ---- */
  vendorPerf: function (u) {
    if (!can_(u, 'vendors', 'read') && !can_(u, 'evals', 'read')) throw new Error('No access.');
    return vendorPerf_();
  },

  payList: function (u, a) {
    need_(u, 'pay', 'read');
    const p = byId_('PROC', a.proc_id); if (!p) throw new Error('Tender record not found.');
    const rows = readAll_('PAY').filter(function (x) { return x.proc_id === p.id; })
      .sort(function (x, y) { return (Number(x.trigger) - Number(y.trigger)) || x.created_at.localeCompare(y.created_at); });
    const pj = lastPrj_(p.id);
    rows.forEach(function (x) { const rd = payReady_(x, pj); x.siap = rd.ok; x.alasan = rd.why || ''; });
    return { rows: rows, progress: pj ? Number(pj.progress) || 0 : 0, garansi_akhir: pj ? pj.garansi_akhir : '', nilai_po: p.nilai_po, pemenang: p.pemenang, no_po: p.no_po };
  },
  payDefault: function (u, a) {
    need_(u, 'pay', 'write');
    return withLock_(function () {
      const p = byId_('PROC', a.proc_id); if (!p) throw new Error('Tender record not found.');
      if (!p.pemenang || !Number(p.nilai_po)) throw new Error('Set the winning vendor and PO value first.');
      if (readAll_('PAY').some(function (x) { return x.proc_id === p.id; })) throw new Error('A payment schedule already exists.');
      const now = nowStr_();
      let rt = Number(getSettings_().retensi_persen); if (isNaN(rt) || rt < 0 || rt > 20) rt = 5;
      const plan = [['Down Payment', 20, 0, 'Progress'], ['Term 1', 30, 30, 'Progress'], ['Term 2', 30, 60, 'Progress']];
      if (20 - rt > 0) plan.push(['Final Payment', 20 - rt, 100, 'Progress']);
      if (rt > 0) plan.push(['Retention / Warranty', rt, 100, 'Retensi']);
      plan.forEach(function (t) {
        insert_('PAY', { jenis: t[3], id: id_('pay'), ppc_id: p.ppc_id, proc_id: p.id, nama_project: p.nama_project, termin: t[0], persen: t[1], trigger: t[2], nilai: Math.round(Number(p.nilai_po) * t[1] / 100), status: 'Belum Dibayar', created_by: u.nama, created_at: now, updated_at: now });
      });
      log_(u, 'skema-pembayaran', 'pay', p.id);
      return true;
    });
  },
  /* ---- Routing permohonan: terima / tolak / alihkan oleh manager ---- */
  route: function (u, a) {
    return withLock_(function () {
      const p = byId_('PPC', a.ppc_id); if (!p) throw new Error('Request not found.');
      const act = a.action, note = String(a.note || '').trim().slice(0, 1000), sec = DEST_SECTION[p.tujuan];
      const isDest = !!sec && (u.role === 'ADMIN' || u.role === sec + '_MGR'), isPpc = u.role === 'ADMIN' || u.role === 'PPC_MGR';
      if (act === 'accept' || act === 'reject') {
        if (!isDest) throw new Error('Only the manager of the receiving section can respond to this request.');
        if (p.terima_status !== 'Pending') throw new Error('This request is not waiting for a decision.');
        if (act === 'reject' && !note) throw new Error('Please give a reason for rejecting this request.');
        const patch = { terima_status: act === 'accept' ? 'Accepted' : 'Rejected', terima_oleh: u.nama, terima_ts: nowStr_(), terima_catatan: note, updated_at: nowStr_() };
        if (act === 'accept' && p.status === 'Baru') patch.status = 'Diteruskan';
        update_('PPC', p.id, patch); routeLog_(u, Object.assign({}, p, patch), act === 'accept' ? 'Accepted' : 'Rejected', note);
        log_(u, 'routing-' + act, 'ppc', p.id); return true;
      }
      if (act === 'forward') {
        const to = String(a.tujuan || '');
        if (FORWARD_TO.indexOf(to) < 0) throw new Error('Choose where to forward this request.');
        if (to === p.tujuan) throw new Error('This request is already forwarded to ' + to + '.');
        if (!(isPpc || isDest)) throw new Error('Only the PPC manager or the current receiving manager can forward this request.');
        const patch = { tujuan: to, terima_status: DEST_SECTION[to] ? 'Pending' : 'Accepted', terima_oleh: DEST_SECTION[to] ? '' : u.nama, terima_ts: DEST_SECTION[to] ? '' : nowStr_(), terima_catatan: DEST_SECTION[to] ? '' : 'No acceptance needed (handled outside these modules)', updated_at: nowStr_() };
        update_('PPC', p.id, patch); routeLog_(u, Object.assign({}, p, patch), isDest && !isPpc ? 'Redirected' : 'Re-forwarded', note);
        log_(u, 'routing-forward', 'ppc', p.id); return true;
      }
      throw new Error('Unknown action.');
    });
  },
  routeList: function (u, a) {
    if (!can_(u, 'ppc', 'read') && !/_MGR$/.test(u.role)) throw new Error('No access.');
    return readAll_('ROUTE').filter(function (x) { return x.ppc_id === a.ppc_id; }).sort(function (x, y) { return y.ts.localeCompare(x.ts); });
  },
  incoming: function (u) {
    const r = incomingFor_(u); if (!r) throw new Error('No access.'); return r;
  },

  /* ---- Verifikasi hasil kerja & serah-terima antar manager ---- */
  verify: function (u, a) {
    const m = a.modul; if (!VERIF_MODS[m]) throw new Error('Invalid module.');
    const act = a.action, note = String(a.note || '').trim().slice(0, 1000), to = String(a.to || '');
    return withLock_(function () {
      const rec = byId_(ENT[m].sheet, a.ref_id); if (!rec) throw new Error('Record not found.');
      const mgr = isSectionMgr_(u, m), now = nowStr_(), patch = { updated_at: now };
      const okTo = function () {
        if (['PPC', 'ENGINEERING', 'PROCUREMENT', 'PROJECT', 'OPERATION'].indexOf(to) < 0 || to === SECTION[m]) throw new Error('Choose another section to hand this over to.');
        patch.ho_to = to; patch.ho_status = 'Pending'; patch.ho_by = u.nama; patch.ho_ts = now; patch.ho_note = note;
      };
      if (act === 'submit') {
        need_(u, m, 'write');
        if (!canWork_(u, m, rec)) throw new Error('You cannot submit this item: it is assigned to someone else, or already waiting for verification.');
        if (['', 'Working', 'Returned'].indexOf(rec.verif_status || '') < 0) throw new Error('This item has already been submitted.');
        patch.verif_status = 'Submitted'; patch.verif_by = u.nama; patch.verif_ts = now; patch.verif_note = note;
        if (m === 'eng' && rec.status !== 'Selesai') patch.status = 'Review';
        update_(ENT[m].sheet, rec.id, patch); verifLog_(u, m, rec, 'Submitted', note); return true;
      }
      if (act === 'ho_accept' || act === 'ho_reject') {
        const dest = rec.ho_to; if (!dest || rec.ho_status !== 'Pending') throw new Error('There is no handover waiting for a decision.');
        if (!(u.role === 'ADMIN' || u.role === dest + '_MGR')) throw new Error('Only the manager of the receiving section can respond to this handover.');
        if (act === 'ho_reject' && !note) throw new Error('Please give a reason for rejecting this handover.');
        update_(ENT[m].sheet, rec.id, { ho_status: act === 'ho_accept' ? 'Accepted' : 'Rejected', ho_by: u.nama, ho_ts: now, ho_note: note, updated_at: now });
        verifLog_(u, m, rec, act === 'ho_accept' ? 'Handover accepted' : 'Handover rejected', note, dest); return true;
      }
      if (!mgr) throw new Error('Only the section manager can do this.');
      if (act === 'return') {
        if (!note) throw new Error('Please explain what needs to be corrected.');
        patch.verif_status = 'Returned'; patch.verif_by = u.nama; patch.verif_ts = now; patch.verif_note = note;
        update_(ENT[m].sheet, rec.id, patch); verifLog_(u, m, rec, 'Returned', note); return true;
      }
      if (act === 'approve') {
        if (m === 'proc' && !(rec.pemenang && rec.no_po)) throw new Error('Set the winning vendor and the PO number before approving this tender.');
        patch.verif_status = 'Approved'; patch.verif_by = u.nama; patch.verif_ts = now; patch.verif_note = note;
        const full = Number(rec.progress) >= 100;
        if (m === 'proc') patch.status = 'PO Terbit';
        else if (full) {
          patch.progress = '100';
          if (m === 'eng') patch.status = 'Selesai';
          else if (m === 'ops') { patch.status = 'Done'; if (!rec.tgl_selesai) patch.tgl_selesai = today_(); }
          else if (m === 'prj') { patch.status = rec.tgl_serah_terima ? 'Serah Terima' : 'Selesai'; if (!rec.tgl_selesai) patch.tgl_selesai = today_(); }
        } else if (m === 'eng' && rec.status === 'Review') patch.status = 'Proses';
        if (to) okTo();
        update_(ENT[m].sheet, rec.id, patch);
        verifLog_(u, m, rec, 'Approved', note); if (to) verifLog_(u, m, rec, 'Handover requested', note, to); return true;
      }
      if (act === 'handover') {
        if (['', 'Approved'].indexOf(rec.verif_status || '') < 0) throw new Error('Approve the submitted work before handing it over.');
        if (rec.ho_status === 'Pending' || rec.ho_status === 'Accepted') throw new Error('This item is already handed over.');
        okTo(); update_(ENT[m].sheet, rec.id, patch); verifLog_(u, m, rec, 'Handover requested', note, to); return true;
      }
      throw new Error('Unknown action.');
    });
  },
  verifList: function (u, a) {
    if (!VERIF_MODS[a.modul]) throw new Error('Invalid module.');
    if (!can_(u, a.modul, 'read') && !/_MGR$/.test(u.role)) throw new Error('No access.');
    return readAll_('VERIF').filter(function (x) { return x.modul === a.modul && x.ref_id === a.ref_id; }).sort(function (x, y) { return y.ts.localeCompare(x.ts); });
  },
  inbox: function (u) {
    const v = verifyFor_(u); if (!v) throw new Error('No access.');
    return { routing: incomingFor_(u), verify: v };
  },

  /* ---- Disposisi pekerjaan oleh manager ---- */
  assign: function (u, a) {
    const m = a.modul; if (!PIC_FIELD[m]) throw new Error('Invalid module.');
    if (!isSectionMgr_(u, m)) throw new Error('Only the section manager can assign work.');
    return withLock_(function () {
      const rec = byId_(ENT[m].sheet, a.ref_id); if (!rec) throw new Error('Record not found.');
      const pic = String(a.pic || '').trim(); if (!pic) throw new Error('Choose a person to assign.');
      const usr = readAll_('Users').find(function (x) { return x.nama === pic && x.aktif === 'Y'; });
      if (!usr || [SECTION[m], SECTION[m] + '_MGR', 'ADMIN'].indexOf(usr.role) < 0) throw new Error('This person does not belong to this section.');
      const patch = { updated_at: nowStr_() }; patch[PIC_FIELD[m]] = pic;
      update_(ENT[m].sheet, rec.id, patch);
      insert_('DISPO', { id: id_('dsp'), modul: m, ref_id: rec.id, ppc_id: m === 'ppc' ? rec.id : (rec.ppc_id || ''), judul: titleOf_(m, rec), dari: u.nama, kepada: pic, instruksi: String(a.instruksi || '').slice(0, 1000), due: a.due || '', ts: nowStr_() });
      log_(u, 'disposisi', m, rec.id);
      return true;
    });
  },
  dispoList: function (u, a) {
    if (!PIC_FIELD[a.modul]) throw new Error('Invalid module.');
    need_(u, a.modul, 'read');
    return readAll_('DISPO').filter(function (x) { return x.modul === a.modul && x.ref_id === a.ref_id; }).sort(function (x, y) { return y.ts.localeCompare(x.ts); });
  },
  /* ---- Hapus project beserta seluruh data turunannya (khusus Administrator; manager Operasional untuk work order) ---- */
  purgePreview: function (u, a) {
    const m = purgeCheck_(u, a.modul), rec = byId_(ENT[m].sheet, a.id); if (!rec) throw new Error('Record not found.');
    const T = purgeSet_(m, a.id), all = purgeAll_(T);
    const counts = {}; Object.keys(T).forEach(function (n) { if (T[n].length) counts[n] = T[n].length; });
    counts.progress = readAll_('PROGRESS').filter(function (r) { return all.indexOf(r.ref_id) >= 0; }).length;
    counts.docs = readAll_('DOCS').filter(function (r) { return all.indexOf(r.ref_id) >= 0; }).length;
    return { nama: rec.nama_project || rec.judul || rec.id, counts: counts };
  },
  purge: function (u, a) {
    const m = purgeCheck_(u, a.modul), trash = [];
    withLock_(function () {
      const rec = byId_(ENT[m].sheet, a.id); if (!rec) throw new Error('Record not found.');
      const T = purgeSet_(m, a.id), all = purgeAll_(T), inAll = function (x) { return all.indexOf(x) >= 0; };
      deleteWhere_('PROGRESS', function (r) { return inAll(r.ref_id); });
      deleteWhere_('DOCS', function (r) { return inAll(r.ref_id); }).forEach(function (d) { trash.push(d.file_id); });
      deleteWhere_('DISPO', function (r) { return inAll(r.ref_id); });
      if (m === 'ppc') deleteWhere_('ROUTE', function (r) { return r.ppc_id === a.id; });
      ['EVALS', 'PAY', 'OFFERS', 'INSP', 'PRJ', 'PROC', 'ENG', 'OPS', 'PPC'].forEach(function (n) {
        if (T[n].length) deleteWhere_(n, function (r) { return T[n].indexOf(r.id) >= 0; });
      });
      log_(u, 'hapus-lengkap', m, a.id);
    });
    trash.forEach(function (id) { try { DriveApp.getFileById(id).setTrashed(true); } catch (e) {} });
    return true;
  },
  masterSeed: function (u) { needAdmin_(u); return withLock_(function () { return seedMaster_(); }); },

  /* ---- Akun & pengaturan ---- */
  changePassword: function (u, a) {
    return withLock_(function () {
      const me = byId_('Users', u.id);
      if (!me || hash_(me.salt, String(a.old || '')) !== me.hash) throw new Error('The current password is wrong.');
      if (!a.neu || String(a.neu).length < 6) throw new Error('The new password must be at least 6 characters.');
      const salt = Utilities.getUuid();
      update_('Users', me.id, { salt: salt, hash: hash_(salt, String(a.neu)) });
      log_(u, 'ganti-password', 'users', me.id);
      return true;
    });
  },
  saveSettings: function (u, a) {
    needAdmin_(u);
    const v = Object.assign(getSettings_(), a.values || {});
    const sum = function (l, p) { return l.reduce(function (s, k) { return s + (Number(v[p + k]) || 0); }, 0); };
    if (Number(v.bobot_teknis) + Number(v.bobot_nonteknis) !== 100) throw new Error('Technical + non-technical weights must total 100%.');
    if (sum(TECH, 'w_') !== 100) throw new Error('Technical aspect weights must total 100% (currently ' + sum(TECH, 'w_') + '%).');
    if (sum(NONT, 'w_') !== 100) throw new Error('Non-technical aspect weights must total 100% (currently ' + sum(NONT, 'w_') + '%).');
    const th = Number(v.ambang_layak); if (isNaN(th) || th < 0 || th > 100) throw new Error('The eligibility threshold must be between 0 and 100.');
    const rt = Number(v.retensi_persen); if (isNaN(rt) || rt < 0 || rt > 20) throw new Error('Default retention must be between 0 and 20%.');
    if (!/^[A-Za-z0-9]{1,8}$/.test(v.kode_tender)) throw new Error('The tender code must be 1–8 letters or digits.');
    Object.keys(DEFAULTS).forEach(function (k) { if (k !== 'root_folder_id' && a.values && a.values[k] !== undefined) setSetting_(k, a.values[k]); });
    log_(u, 'pengaturan', 'settings', '');
    return true;
  }
};

/* ================= HELPER LANJUTAN ================= */
function dataset_() {
  const D = {}; ['PPC', 'ENG', 'PROC', 'PRJ', 'OPS', 'INSP', 'OFFERS', 'EVALS', 'PROGRESS', 'Vendors'].forEach(function (n) { D[n] = readAll_(n); });
  return D;
}
function chainOf_(ppc, D) {
  const vn = function (id) { const v = D.Vendors.find(function (x) { return x.id === id; }); return v ? v.nama : ''; };
  return {
    ppc: ppc,
    eng: D.ENG.filter(function (x) { return x.ppc_id === ppc.id; }),
    proc: D.PROC.filter(function (x) { return x.ppc_id === ppc.id; }).map(function (p) {
      return Object.assign({}, p, { pemenang_nama: vn(p.pemenang), offers: D.OFFERS.filter(function (o) { return o.proc_id === p.id; }).map(function (o) { return Object.assign({}, o, { vendor_nama: vn(o.vendor) }); }) });
    }),
    prj: D.PRJ.filter(function (x) { return x.ppc_id === ppc.id; }).map(function (p) {
      return Object.assign({}, p, { vendor_nama: vn(p.vendor), evals: D.EVALS.filter(function (e) { return e.prj_id === p.id; }).map(function (e) { return { tanggal: e.tanggal, skor_total: e.skor_total, skor_teknis: e.skor_teknis, skor_nonteknis: e.skor_nonteknis }; }) });
    }),
    timeline: D.PROGRESS.filter(function (x) { return x.ppc_id === ppc.id; }).sort(function (a, b) { return (b.tanggal + b.ts).localeCompare(a.tanggal + a.ts); }).slice(0, 15)
  };
}
function rootFolder_() {
  const s = getSettings_();
  if (s.root_folder_id) { try { return DriveApp.getFolderById(s.root_folder_id); } catch (e) {} }
  const f = DriveApp.createFolder('Monitoring Project - Dokumen');
  setSetting_('root_folder_id', f.getId());
  return f;
}
function folderFor_(ppcId, label) {
  const root = rootFolder_(), p = byId_('PPC', ppcId);
  const name = (p ? p.no_dokumen.replace(/\//g, '-') + ' - ' + p.nama_project : 'Operations - ' + (label || 'General')).replace(/[\\\/:*?"<>|]/g, '_').slice(0, 90);
  const it = root.getFoldersByName(name);
  return it.hasNext() ? it.next() : root.createFolder(name);
}

function seedMaster_() {
  const rows = readAll_('Master'), have = {};
  rows.forEach(function (r) { have[r.kategori] = 1; });
  let n = 0;
  Object.keys(MASTER_DEF).forEach(function (c) {
    if (!have[c]) MASTER_DEF[c].forEach(function (v, i) { insert_('Master', { id: id_('mst'), kategori: c, nilai: v, parent: '', bobot: STAGE_W[c] ? STAGE_W[c][i] : '' }); n++; });
  });
  // data tahapan lama tanpa bobot: isi bobot bawaan jika daftarnya masih sama dengan bawaan
  Object.keys(STAGE_W).forEach(function (c) {
    const L = rows.filter(function (r) { return r.kategori === c; });
    if (L.length === MASTER_DEF[c].length && L.every(function (r, i) { return r.bobot === '' && r.nilai === MASTER_DEF[c][i]; }))
      L.forEach(function (r, i) { update_('Master', r.id, { bobot: String(STAGE_W[c][i]) }); n++; });
  });
  return n;
}
function docCats_(m) {
  const l = readAll_('Master').filter(function (x) { return x.kategori === DOCKEY[m]; }).map(function (x) { return x.nilai; });
  return l.length ? l : DOCCAT[m];
}

function lastPrj_(procId) {
  return readAll_('PRJ').filter(function (r) { return r.proc_id === procId; }).pop() || null;
}
/* Termin biasa: cukup progress project. Retensi: progress 100% DAN masa garansi (jika ada) sudah berakhir. */
function payReady_(r, prj) {
  const prog = prj ? Number(prj.progress) || 0 : 0, tg = Number(r.trigger) || 0;
  if (prog < tg) return { ok: false, why: 'Waiting for progress ' + tg + '% (now ' + prog + '%)' };
  if (r.jenis === 'Retensi') {
    if (prog < 100) return { ok: false, why: 'Waiting for progress 100% (now ' + prog + '%)' };
    const g = prj && prj.garansi_akhir;
    if (g && today_() < g) return { ok: false, why: 'Waiting for the warranty to end on ' + g };
  }
  return { ok: true, why: '' };
}
function projProgress_(procId) {
  const x = readAll_('PRJ').filter(function (r) { return r.proc_id === procId; }).pop();
  return x ? Number(x.progress) || 0 : 0;
}

/* Menerjemahkan nilai bawaan (kategori dokumen, tahapan, kategori vendor, nama termin) ke bahasa Inggris. Berjalan sekali. */
function remap_(name, col, fn) {
  const sh = sh_(name), cols = SHEETS[name], last = sh.getLastRow(); if (last < 2) return;
  const vals = sh.getRange(2, 1, last - 1, cols.length).getValues(), ci = cols.indexOf(col); let ch = false;
  const out = vals.map(function (r) {
    const o = {}; cols.forEach(function (c, j) { o[c] = norm_(r[j]); });
    const n = fn(o); if (n !== undefined && n !== o[col]) { ch = true; return [n]; } return [o[col]];
  });
  if (ch) { sh.getRange(2, ci + 1, last - 1, 1).setValues(out); bust_(name); }
}
function migrateEn_() {
  withLock_(function () {
    if (getSettings_().lang_en === '1') return;
    const DOC = { 'Surat Permohonan': 'Request Letter', 'Lampiran Pemohon': 'Requester Attachments', 'Lainnya': 'Others', 'Dokumen Tender': 'Tender Document', 'Gambar': 'Drawings', 'Perkiraan Harga': 'Cost Estimate',
      'Perbandingan Vendor': 'Vendor Comparison', 'Ringkasan Tender': 'Tender Summary', 'Dokumen Pemenang': 'Winner Documents', 'Dokumen Penawaran': 'Bid Document', 'Klarifikasi': 'Clarification', 'Penawaran': 'Bid',
      'Serah Terima': 'Handover', 'Garansi': 'Warranty', 'Bukti Bayar': 'Payment Proof', 'Berita Acara Progress': 'Progress Report' };
    const STG = { 'Pengumpulan data dan survey': 'Data collection and survey', 'Gambar desain': 'Design drawings', 'Penyusunan BoQ': 'BoQ preparation', 'Perkiraan harga (OE/HPS)': 'Cost estimate (OE/HPS)',
      'Penyusunan dokumen tender': 'Tender document drafting', 'Review dan finalisasi': 'Review and finalization', 'Penyusunan daftar vendor': 'Vendor shortlist', 'Undangan tender': 'Tender invitation',
      'Penjelasan pekerjaan (aanwijzing)': 'Pre-bid briefing', 'Penerimaan penawaran': 'Bid submission', 'Klarifikasi dan evaluasi': 'Clarification and evaluation', 'Penetapan pemenang dan PO': 'Winner award and PO',
      'Mobilisasi': 'Mobilization', 'Pekerjaan persiapan': 'Preparatory work', 'Pekerjaan utama': 'Main works', 'Testing dan commissioning': 'Testing and commissioning', 'Serah terima': 'Handover' };
    const VEN = { 'Multi disiplin': 'Multi-discipline', 'Lainnya': 'Others' }, TUJ = { 'Operasional': 'Operations' };
    const PAYN = { 'DP': 'Down Payment', 'Termin 1': 'Term 1', 'Termin 2': 'Term 2', 'Pelunasan': 'Final Payment', 'Retensi / Garansi': 'Retention / Warranty' };
    remap_('Master', 'nilai', function (o) {
      const m = /^Dokumen /.test(o.kategori) ? DOC : /^Tahapan /.test(o.kategori) ? STG : o.kategori === 'Kategori Vendor' ? VEN : o.kategori === 'Tujuan PPC' ? TUJ : null;
      return m && m[o.nilai] ? m[o.nilai] : undefined;
    });
    remap_('DOCS', 'kategori', function (o) { return DOC[o.kategori]; });
    remap_('PROGRESS', 'tahapan', function (o) { return STG[o.tahapan]; });
    remap_('PROGRESS', 'deskripsi', function (o) {
      if (o.deskripsi === 'Status diubah menjadi Selesai') return 'Status changed to Completed';
      if (o.deskripsi.indexOf('Revisi dokumen tender → ') === 0) return o.deskripsi.replace('Revisi dokumen tender → ', 'Tender document revised → ');
    });
    remap_('Vendors', 'kategori', function (o) { return VEN[o.kategori]; });
    remap_('PPC', 'tujuan', function (o) { return TUJ[o.tujuan]; });
    remap_('PAY', 'termin', function (o) { return PAYN[o.termin]; });
    setSetting_('lang_en', '1');
  });
}

/* Permohonan yang menunggu keputusan manager (atau dikembalikan/ditolak). Null untuk non-manager. */
function incomingFor_(u) {
  if (u.role !== 'ADMIN' && !/_MGR$/.test(u.role)) return null;
  const P = readAll_('PPC'), R = readAll_('ROUTE'), sec = baseRole_(u.role), adm = u.role === 'ADMIN';
  const secOf = function (p) { return DEST_SECTION[p.tujuan] || ''; };
  const fwd = function (p) { return R.filter(function (x) { return x.ppc_id === p.id && ['Forwarded', 'Re-forwarded', 'Redirected'].indexOf(x.aksi) >= 0; }).pop() || {}; };
  const pack = function (p) { const f = fwd(p); return { id: p.id, no: p.no_dokumen, nama: p.nama_project, dinas: p.dinas, pic_dinas: p.pic_dinas, tujuan: p.tujuan, deskripsi: p.deskripsi, tgl_masuk: p.tgl_masuk, tgl_target: p.tgl_target,
    terima_status: p.terima_status, terima_oleh: p.terima_oleh, terima_ts: p.terima_ts, terima_catatan: p.terima_catatan, dari: f.dari || p.created_by, dari_note: f.catatan || '', dari_ts: f.ts || p.created_at }; };
  let pending, rejected, decided = [];
  if (adm || sec === 'PPC') {
    pending = P.filter(function (p) { return p.terima_status === 'Pending'; });
    rejected = P.filter(function (p) { return p.terima_status === 'Rejected'; });
  } else {
    pending = P.filter(function (p) { return p.terima_status === 'Pending' && secOf(p) === sec; });
    rejected = [];
    decided = P.filter(function (p) { return (p.terima_status === 'Accepted' || p.terima_status === 'Rejected') && p.terima_oleh && secOf(p) === sec; })
      .sort(function (a, b) { return (b.terima_ts || '').localeCompare(a.terima_ts || ''); }).slice(0, 15);
  }
  return { pending: pending.map(pack), rejected: rejected.map(pack), decided: decided.map(pack) };
}

/**
 * LUPA PASSWORD? Jalankan fungsi ini dari editor Apps Script:
 * 1) Ubah USERNAME dan NEW_PASSWORD di bawah (password minimal 6 karakter).
 * 2) Pilih fungsi "resetPassword" di menu dropdown editor, lalu klik Run.
 * 3) Login dengan password baru, lalu ganti lagi di menu My Account. Setelah itu, kembalikan NEW_PASSWORD ke teks kosong.
 * Fungsi ini juga membuka kunci login (5 kali salah = terkunci 10 menit) dan mengaktifkan akun bila sempat nonaktif.
 */
function resetPassword() {
  const USERNAME = 'admin';
  const NEW_PASSWORD = 'GantiPasswordBaru123';
  if (NEW_PASSWORD.length < 6) throw new Error('Password minimal 6 karakter.');
  const name = USERNAME.trim().toLowerCase(), salt = Utilities.getUuid(), hash = hash_(salt, NEW_PASSWORD);
  const u = readAll_('Users').find(function (x) { return x.username === name; });
  if (u) update_('Users', u.id, { salt: salt, hash: hash, aktif: 'Y' });
  else insert_('Users', { id: id_('usr'), username: name, nama: name === 'admin' ? 'Administrator' : name, role: name === 'admin' ? 'ADMIN' : 'PPC', salt: salt, hash: hash, aktif: 'Y', created_at: nowStr_() });
  CacheService.getScriptCache().remove('fail_' + name);
  Logger.log('Password untuk "' + name + '" sudah di-reset. Silakan login dengan password baru.');
}

/* Penghapusan lengkap: kumpulkan semua data turunan dari sebuah PPC / Engineering / Procurement / Project / Work order */
function purgeCheck_(u, m) {
  if (['ppc', 'eng', 'proc', 'prj', 'ops'].indexOf(m) < 0) throw new Error('Invalid module.');
  if (u.role !== 'ADMIN') throw new Error('Only an administrator can delete a project or work order.');
  return m;
}
function purgeSet_(m, id) {
  const T = { PPC: [], ENG: [], PROC: [], PRJ: [], OPS: [], INSP: [], OFFERS: [], EVALS: [], PAY: [] };
  const ids = function (name, f) { return readAll_(name).filter(f).map(function (x) { return x.id; }); };
  const has = function (arr, v) { return arr.indexOf(v) >= 0; };
  if (m === 'ppc') { T.PPC = [id]; ['ENG', 'PROC', 'PRJ', 'OPS', 'INSP', 'OFFERS', 'EVALS', 'PAY'].forEach(function (n) { T[n] = ids(n, function (x) { return x.ppc_id === id; }); }); }
  else if (m === 'eng') {
    T.ENG = [id]; T.PROC = ids('PROC', function (x) { return x.eng_id === id; });
    T.PRJ = ids('PRJ', function (x) { return x.eng_id === id || has(T.PROC, x.proc_id); });
    T.OFFERS = ids('OFFERS', function (x) { return has(T.PROC, x.proc_id); }); T.PAY = ids('PAY', function (x) { return has(T.PROC, x.proc_id); });
    T.EVALS = ids('EVALS', function (x) { return has(T.PRJ, x.prj_id); });
  } else if (m === 'proc') {
    T.PROC = [id]; T.PRJ = ids('PRJ', function (x) { return x.proc_id === id; });
    T.OFFERS = ids('OFFERS', function (x) { return x.proc_id === id; }); T.PAY = ids('PAY', function (x) { return x.proc_id === id; });
    T.EVALS = ids('EVALS', function (x) { return has(T.PRJ, x.prj_id); });
  } else if (m === 'prj') { T.PRJ = [id]; T.EVALS = ids('EVALS', function (x) { return x.prj_id === id; }); }
  else if (m === 'ops') { T.OPS = [id]; T.INSP = ids('INSP', function (x) { return x.ops_id === id; }); }
  return T;
}
function purgeAll_(T) { const all = []; Object.keys(T).forEach(function (n) { T[n].forEach(function (i) { all.push(i); }); }); return all; }

/* Antrian manager: hasil kerja menunggu verifikasi, serah-terima menunggu diterima, serah-terima yang ditolak */
function verifyFor_(u) {
  if (u.role !== 'ADMIN' && !/_MGR$/.test(u.role)) return null;
  const adm = u.role === 'ADMIN', sec = baseRole_(u.role), out = { submitted: [], handovers: [], rejected: [] };
  const tgt = { eng: 'tgl_finish', prj: 'tgl_target', ops: 'tgl_target', proc: 'tgl_tender' };
  Object.keys(VERIF_MODS).forEach(function (m) {
    readAll_(ENT[m].sheet).forEach(function (r) {
      const mine = adm || SECTION[m] === sec;
      const pack = function () { return { modul: m, id: r.id, nama: titleOf_(m, r), pic: r[PIC_FIELD[m]], progress: r.progress, status: r.status, target: r[tgt[m]], verif_status: r.verif_status, verif_by: r.verif_by, verif_ts: r.verif_ts, verif_note: r.verif_note, ho_to: r.ho_to, ho_status: r.ho_status, ho_by: r.ho_by, ho_ts: r.ho_ts, ho_note: r.ho_note }; };
      if (mine && r.verif_status === 'Submitted') out.submitted.push(pack());
      if (r.ho_status === 'Pending' && (adm || r.ho_to === sec)) out.handovers.push(pack());
      if (mine && r.ho_status === 'Rejected') out.rejected.push(pack());
    });
  });
  return out;
}
