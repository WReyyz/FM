'use strict';

/**
 * REST API adapter replacing google.script.run.rpc() while keeping the same
 * api(method, args) signature, LC client list cache, and AUTH handling.
 */

const S = { token: '', reload: null, nav: 0, preDash: null };
try {
  localStorage.removeItem('mp_token');
  sessionStorage.removeItem('mp_token');
} catch (_) {}

let pend = 0;
const busy = (d) => {
  pend = Math.max(0, pend + d);
  const b = document.getElementById('ldbar');
  if (b) b.classList.toggle('on', pend > 0);
};

const LC = {};
const lkey = (a) => 'list:' + JSON.stringify(a);
const MUTATING = new Set([
  'save', 'remove', 'progressAdd', 'progressDelete', 'newRevision',
  'assign', 'route', 'payDefault', 'docUpload', 'docDelete',
  'changePassword', 'saveSettings', 'masterSeed', 'purge', 'verify',
]);

function patchLC(k, row, delId) {
  const key = lkey({ ent: k });
  const cur = LC[key];
  if (!cur) return;
  LC[key] = delId
    ? cur.filter((r) => r.id !== delId)
    : cur.some((r) => r.id === row.id)
      ? cur.map((r) => (r.id === row.id ? Object.assign({}, r, row) : r))
      : cur.concat([row]);
}

function buildFilterQuery(filter) {
  if (!filter || typeof filter !== 'object') return '';
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(filter)) {
    if (v !== undefined && v !== null && v !== '') {
      qs.append(`filter[${k}]`, String(v));
    }
  }
  const s = qs.toString();
  return s ? `?${s}` : '';
}

function mapRpcToHttp(method, args = {}) {
  switch (method) {
    case 'login':
      return { url: '/api/auth/login', method: 'POST', body: args };
    case 'logout':
      return { url: '/api/auth/logout', method: 'POST', body: {} };
    case 'changePassword':
      return { url: '/api/account/password', method: 'POST', body: args };
    case 'bootstrap':
      return { url: '/api/bootstrap' + (args.dash ? '?dash=1' : ''), method: 'GET' };
    case 'refs':
      return { url: '/api/refs', method: 'GET' };
    case 'dashboard':
      return { url: '/api/dashboard', method: 'GET' };
    case 'search':
      return { url: `/api/search?q=${encodeURIComponent(args.q || '')}`, method: 'GET' };
    case 'report':
      return { url: `/api/report/${encodeURIComponent(args.ppc_id)}`, method: 'GET' };
    case 'peekNo':
      return { url: '/api/next-number', method: 'GET' };
    case 'newRevision':
      return { url: `/api/eng/${encodeURIComponent(args.id)}/revise`, method: 'POST', body: {} };
    case 'list':
      return {
        url: `/api/${encodeURIComponent(args.ent)}${buildFilterQuery(args.filter)}`,
        method: 'GET',
      };
    case 'save': {
      const data = args.data || {};
      if (data.id) {
        return {
          url: `/api/${encodeURIComponent(args.ent)}/${encodeURIComponent(data.id)}`,
          method: 'PUT',
          body: data,
        };
      }
      return {
        url: `/api/${encodeURIComponent(args.ent)}`,
        method: 'POST',
        body: data,
      };
    }
    case 'remove':
      return {
        url: `/api/${encodeURIComponent(args.ent)}/${encodeURIComponent(args.id)}`,
        method: 'DELETE',
      };
    case 'route':
      return {
        url: `/api/route/${encodeURIComponent(args.ppc_id)}`,
        method: 'POST',
        body: { action: args.action, tujuan: args.tujuan, note: args.note },
      };
    case 'routeList':
      return {
        url: `/api/route/${encodeURIComponent(args.ppc_id)}/history`,
        method: 'GET',
      };
    case 'incoming':
      return { url: '/api/incoming', method: 'GET' };
    case 'inbox':
      return { url: '/api/inbox', method: 'GET' };
    case 'verify':
      return {
        url: `/api/verify/${encodeURIComponent(args.modul)}/${encodeURIComponent(args.ref_id)}`,
        method: 'POST',
        body: { action: args.action, to: args.to, note: args.note },
      };
    case 'verifList':
      return {
        url: `/api/verify/${encodeURIComponent(args.modul)}/${encodeURIComponent(args.ref_id)}/history`,
        method: 'GET',
      };
    case 'assign':
      return {
        url: `/api/assign/${encodeURIComponent(args.modul)}/${encodeURIComponent(args.ref_id)}`,
        method: 'POST',
        body: { pic: args.pic, instruksi: args.instruksi, due: args.due },
      };
    case 'dispoList':
      return {
        url: `/api/dispositions/${encodeURIComponent(args.modul)}/${encodeURIComponent(args.ref_id)}`,
        method: 'GET',
      };
    case 'progressList':
      return {
        url: `/api/progress/${encodeURIComponent(args.modul)}/${encodeURIComponent(args.ref_id)}`,
        method: 'GET',
      };
    case 'progressAdd':
      return {
        url: `/api/progress/${encodeURIComponent(args.modul)}/${encodeURIComponent(args.ref_id)}`,
        method: 'POST',
        body: {
          tanggal: args.tanggal,
          persen: args.persen,
          deskripsi: args.deskripsi,
          catatan: args.catatan,
          tahapan: args.tahapan,
        },
      };
    case 'progressDelete':
      return { url: `/api/progress/${encodeURIComponent(args.id)}`, method: 'DELETE' };
    case 'payList':
      return { url: `/api/pay/${encodeURIComponent(args.proc_id)}`, method: 'GET' };
    case 'payDefault':
      return { url: `/api/pay/${encodeURIComponent(args.proc_id)}/default`, method: 'POST', body: {} };
    case 'vendorPerf':
      return { url: '/api/vendors/performance', method: 'GET' };
    case 'masterSeed':
      return { url: '/api/master/seed', method: 'POST', body: {} };
    case 'saveSettings':
      return { url: '/api/settings', method: 'POST', body: { values: args.values || {} } };
    case 'chain':
      return { url: `/api/chain/${encodeURIComponent(args.ppc_id)}`, method: 'GET' };
    case 'purgePreview':
      return {
        url: `/api/purge/${encodeURIComponent(args.modul)}/${encodeURIComponent(args.id)}/preview`,
        method: 'GET',
      };
    case 'purge':
      return {
        url: `/api/purge/${encodeURIComponent(args.modul)}/${encodeURIComponent(args.id)}`,
        method: 'DELETE',
      };
    case 'docsList':
      return {
        url: `/api/docs/${encodeURIComponent(args.modul)}/${encodeURIComponent(args.ref_id)}`,
        method: 'GET',
      };
    case 'docUpload': {
      const fd = new FormData();
      fd.append('kategori', args.kategori || '');
      if (args.file instanceof Blob) {
        fd.append('file', args.file, args.name || 'document');
        return {
          url: `/api/docs/${encodeURIComponent(args.modul)}/${encodeURIComponent(args.ref_id)}`,
          method: 'POST',
          formData: fd,
        };
      }
      return {
        url: `/api/docs/${encodeURIComponent(args.modul)}/${encodeURIComponent(args.ref_id)}`,
        method: 'POST',
        body: { kategori: args.kategori, name: args.name, mime: args.mime, b64: args.b64 },
      };
    }
    case 'docDelete':
      return { url: `/api/docs/${encodeURIComponent(args.id)}`, method: 'DELETE' };
    default:
      throw new Error(`Endpoint for "${method}" is not implemented.`);
  }
}

async function api0(method, args) {
  const reqSpec = mapRpcToHttp(method, args || {});
  busy(1);
  try {
    const headers = {};
    if (S.token) headers.Authorization = `Bearer ${S.token}`;

    const fetchOpts = { method: reqSpec.method, headers };
    if (reqSpec.formData) {
      fetchOpts.body = reqSpec.formData;
    } else if (reqSpec.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      fetchOpts.body = JSON.stringify(reqSpec.body);
    }

    const res = await fetch(reqSpec.url, fetchOpts);
    const json = await res.json().catch(() => null);
    if (res.ok && json && json.ok) return json.data;
    if (json && json.code === 'AUTH' && typeof window.doLogout === 'function') {
      window.doLogout(true);
    }
    throw new Error((json && json.error) || `Request failed (${res.status})`);
  } finally {
    busy(-1);
  }
}

async function api(method, args) {
  const keep =
    (method === 'save' || method === 'remove') && args && args.ent
      ? LC[lkey({ ent: args.ent })]
      : null;
  const out = await api0(method, args);
  if (MUTATING.has(method)) {
    Object.keys(LC).forEach((k) => delete LC[k]);
    if (keep) LC[lkey({ ent: args.ent })] = keep;
  }
  return out;
}

async function fetchDocBlob(docId) {
  busy(1);
  try {
    const headers = {};
    if (S.token) headers.Authorization = `Bearer ${S.token}`;
    const res = await fetch(`/api/docs/${encodeURIComponent(docId)}/file`, { headers });
    if (!res.ok) {
      const json = await res.json().catch(() => null);
      if (json && json.code === 'AUTH' && typeof window.doLogout === 'function') {
        window.doLogout(true);
      }
      throw new Error((json && json.error) || 'Could not download document.');
    }
    return await res.blob();
  } finally {
    busy(-1);
  }
}

function logoutBeacon(token) {
  if (!token) return;
  try {
    fetch('/api/auth/logout', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: '{}',
      keepalive: true,
    }).catch(() => {});
  } catch (_) {}
}
