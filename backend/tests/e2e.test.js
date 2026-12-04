'use strict';

const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const app = require('../src/app');
const { pool } = require('../src/config/db');

let server;
let base;
const cleanupUsers = [];
const cleanupVendors = [];
const cleanupPpc = [];
const cleanupOps = [];

async function apiReq(method, urlPath, token, body) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${base}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = await res.json();
  return { status: res.status, json };
}

async function loginAs(username, password) {
  const r = await apiReq('POST', '/api/auth/login', null, { username, password });
  assert.strictEqual(r.status, 200, `Login failed for ${username}: ${JSON.stringify(r.json)}`);
  return r.json.data.token;
}

test.before(async () => {
  server = http.createServer(app);
  await new Promise((res) => server.listen(0, '127.0.0.1', res));
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  const admTok = await loginAs('admin', 'admin123');
  for (const id of cleanupPpc) {
    await apiReq('DELETE', `/api/purge/ppc/${id}`, admTok).catch(() => {});
  }
  for (const id of cleanupOps) {
    await apiReq('DELETE', `/api/purge/ops/${id}`, admTok).catch(() => {});
  }
  for (const id of cleanupVendors) {
    await pool.query('DELETE FROM vendors WHERE id = ?', [id]);
  }
  for (const id of cleanupUsers) {
    await pool.query('DELETE FROM users WHERE id = ?', [id]);
  }
  await pool.query("DELETE FROM sessions WHERE user_id = 'usr_admin'");
  server.close();
  await pool.end();
});

test('full Facility Management lifecycle and business rules', async () => {
  const admTok = await loginAs('admin', 'admin123');

  const suffix = Date.now().toString().slice(-5);
  const roleDefs = [
    [`t_ppc_${suffix}`, `Test PPC ${suffix}`, 'PPC'],
    [`t_eng_${suffix}`, `Test Eng ${suffix}`, 'ENGINEERING'],
    [`t_engm_${suffix}`, `Test EngMgr ${suffix}`, 'ENGINEERING_MGR'],
    [`t_prc_${suffix}`, `Test Proc ${suffix}`, 'PROCUREMENT'],
    [`t_prcm_${suffix}`, `Test ProcMgr ${suffix}`, 'PROCUREMENT_MGR'],
    [`t_prj_${suffix}`, `Test Prj ${suffix}`, 'PROJECT'],
    [`t_prjm_${suffix}`, `Test PrjMgr ${suffix}`, 'PROJECT_MGR'],
    [`t_ops_${suffix}`, `Test Ops ${suffix}`, 'OPERATION'],
  ];

  for (const [username, nama, role] of roleDefs) {
    const r = await apiReq('POST', '/api/users', admTok, {
      username, nama, role, aktif: 'Y', password: 'password123',
    });
    assert.strictEqual(r.status, 201);
    cleanupUsers.push(r.json.data.id);
  }

  const ppcTok = await loginAs(`t_ppc_${suffix}`, 'password123');
  const engTok = await loginAs(`t_eng_${suffix}`, 'password123');
  const engMgrTok = await loginAs(`t_engm_${suffix}`, 'password123');
  const procTok = await loginAs(`t_prc_${suffix}`, 'password123');
  const procMgrTok = await loginAs(`t_prcm_${suffix}`, 'password123');
  const prjTok = await loginAs(`t_prj_${suffix}`, 'password123');
  const prjMgrTok = await loginAs(`t_prjm_${suffix}`, 'password123');
  const opsTok = await loginAs(`t_ops_${suffix}`, 'password123');

  // 1. PPC creation & auto-number
  let r = await apiReq('POST', '/api/ppc', ppcTok, {
    nama_project: `Suite Project ${suffix}`,
    dinas: 'Dinas Pekerjaan Umum',
    tgl_masuk: '2026-12-01',
    tgl_target: '2026-12-30',
    tujuan: 'Engineering',
  });
  assert.strictEqual(r.status, 201);
  const ppc = r.json.data;
  cleanupPpc.push(ppc.id);
  assert.match(ppc.no_dokumen, /^\d{3}\/PPC\/\d{4}$/);
  assert.strictEqual(ppc.terima_status, 'Pending');

  // Gate: Engineering blocked before PPC accepted
  r = await apiReq('POST', '/api/eng', engTok, {
    ppc_id: ppc.id,
    engineer: `Test Eng ${suffix}`,
    tgl_start: '2026-12-02',
    tgl_finish: '2026-12-08',
  });
  assert.strictEqual(r.status, 400);

  // Engineering Manager accepts PPC
  r = await apiReq('POST', `/api/route/${ppc.id}`, engMgrTok, { action: 'accept', note: 'OK' });
  assert.strictEqual(r.status, 200);

  // 2. Engineering creation, working days, revision, auto-submit verification
  r = await apiReq('POST', '/api/eng', engTok, {
    ppc_id: ppc.id,
    engineer: `Test Eng ${suffix}`,
    tgl_start: '2026-12-02',
    tgl_finish: '2026-12-08',
    estimasi_harga: 300000000,
  });
  assert.strictEqual(r.status, 201);
  const eng = r.json.data;
  assert.strictEqual(Number(eng.hari_kerja), 5);
  assert(eng.no_tender.endsWith('/Rev.0'));

  r = await apiReq('POST', `/api/eng/${eng.id}/revise`, engTok, {});
  assert.strictEqual(r.status, 200);
  assert(r.json.data.endsWith('/Rev.1'));

  r = await apiReq('POST', `/api/progress/eng/${eng.id}`, engTok, {
    tanggal: '2026-12-05',
    persen: 100,
    deskripsi: 'Done',
    tahapan: 'Review and finalization',
  });
  assert.strictEqual(r.status, 201);

  // Staff blocked while Submitted
  r = await apiReq('PUT', `/api/eng/${eng.id}`, engTok, { deskripsi: 'Edit blocked' });
  assert.strictEqual(r.status, 403);

  r = await apiReq('POST', `/api/verify/eng/${eng.id}`, engMgrTok, {
    action: 'approve',
    to: 'PROCUREMENT',
  });
  assert.strictEqual(r.status, 200);

  // 3. Vendor cannot be deleted + Procurement handover gate
  r = await apiReq('POST', '/api/vendors', procTok, {
    nama: `PT Test Suite ${suffix}`,
    kategori: 'Civil',
    aktif: 'Y',
  });
  assert.strictEqual(r.status, 201);
  const vnd = r.json.data;
  cleanupVendors.push(vnd.id);

  r = await apiReq('DELETE', `/api/vendors/${vnd.id}`, admTok);
  assert.strictEqual(r.status, 400);

  r = await apiReq('POST', '/api/proc', procTok, {
    eng_id: eng.id,
    procurement_pic: `Test Proc ${suffix}`,
    tgl_tender: '2026-12-06',
    vendor_diundang: vnd.id,
  });
  assert.strictEqual(r.status, 400);

  r = await apiReq('POST', `/api/verify/eng/${eng.id}`, procMgrTok, { action: 'ho_accept' });
  assert.strictEqual(r.status, 200);

  r = await apiReq('POST', '/api/proc', procTok, {
    eng_id: eng.id,
    procurement_pic: `Test Proc ${suffix}`,
    tgl_tender: '2026-12-06',
    vendor_diundang: vnd.id,
  });
  assert.strictEqual(r.status, 201);
  const proc = r.json.data;

  r = await apiReq('PUT', `/api/proc/${proc.id}`, procTok, {
    pemenang: vnd.id,
    nilai_po: 200000000,
    no_po: `PO-T-${suffix}`,
  });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.json.data.status, 'Evaluasi');
  assert.strictEqual(r.json.data.verif_status, 'Submitted');

  r = await apiReq('POST', `/api/verify/proc/${proc.id}`, procMgrTok, {
    action: 'approve',
    to: 'PROJECT',
  });
  assert.strictEqual(r.status, 200);

  r = await apiReq('POST', `/api/pay/${proc.id}/default`, procTok, {});
  assert.strictEqual(r.status, 201);

  r = await apiReq('POST', `/api/verify/proc/${proc.id}`, prjMgrTok, { action: 'ho_accept' });
  assert.strictEqual(r.status, 200);

  // 4. Project + Warranty + Evaluation + Operations + Inspection
  r = await apiReq('POST', '/api/prj', prjTok, {
    proc_id: proc.id,
    inspector: `Test Prj ${suffix}`,
    tgl_mulai: '2026-12-09',
    tgl_target: '2026-12-28',
    tgl_serah_terima: '2026-12-28',
    garansi_bulan: 6,
  });
  assert.strictEqual(r.status, 201);
  const prj = r.json.data;
  assert.strictEqual(prj.garansi_akhir, '2027-06-28');

  r = await apiReq('POST', '/api/evals', prjTok, {
    prj_id: prj.id,
    tanggal: '2026-12-28',
    civil: 5,
    administrasi: 5,
  });
  assert.strictEqual(r.status, 201);
  assert.strictEqual(Number(r.json.data.skor_total), 100);

  r = await apiReq('POST', '/api/ops', opsTok, {
    judul: `Ops Suite ${suffix}`,
    pic: `Test Ops ${suffix}`,
    tgl_target: '2026-12-15',
  });
  assert.strictEqual(r.status, 201);
  cleanupOps.push(r.json.data.id);

  // 5. Report & Dashboard
  r = await apiReq('GET', `/api/report/${ppc.id}`, admTok);
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.json.data.ppc.id, ppc.id);

  r = await apiReq('GET', '/api/dashboard', admTok);
  assert.strictEqual(r.status, 200);
  assert(r.json.data.counts.ppc.total >= 1);
});
