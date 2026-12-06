'use strict';

/* =============== UTIL =============== */
let B = null;
const TECH = ['civil', 'mechanical', 'electrical', 'plumbing', 'customize', 'others'];
const NONT = ['administrasi', 'biaya', 'safety', 'komunikasi'];
const LBL = { civil: 'Civil', mechanical: 'Mechanical', electrical: 'Electrical', plumbing: 'Plumbing', customize: 'Customize', others: 'Others', administrasi: 'Administration', biaya: 'Cost', safety: 'Safety', komunikasi: 'Communication' };
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const k in (props || {})) {
    const v = props[k];
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'value') e.value = v;
    else if (k === 'checked' || k === 'disabled' || k === 'selected') e[k] = !!v;
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  kids.flat(9).forEach((c) => {
    if (c == null || c === false) return;
    e.append(c.nodeType ? c : document.createTextNode(c));
  });
  return e;
}

const $ = (s) => document.querySelector(s);
const fmtD = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? `${+m[3]} ${MON[+m[2] - 1]} ${m[1]}` : '–'; };
const fmtRp = (n) => (n === '' || n == null || isNaN(n)) ? '–' : 'Rp ' + Number(n).toLocaleString('en-US');
const fmtSize = (n) => n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const pd = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null; };

function workdays(a, b) {
  const s = pd(a), e = pd(b);
  if (!s || !e || e < s) return 0;
  const hol = new Set(B.refs.holidays || []);
  let n = 0;
  for (const d = new Date(s); d <= e; d.setUTCDate(d.getUTCDate() + 1)) {
    const w = d.getUTCDay();
    if (w && w !== 6 && !hol.has(d.toISOString().slice(0, 10))) n++;
  }
  return n;
}

function addMonths(s, m) {
  const d = pd(s);
  m = Number(m);
  if (!d || !m) return '';
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + m);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.toISOString().slice(0, 10);
}

function sisa(target) {
  if (!target) return '';
  const t = today();
  const pl = (n) => n + ' working day' + (n === 1 ? '' : 's');
  return target >= t ? pl(workdays(t, target)) + ' left' : pl(Math.max(1, workdays(target, t) - 1)) + ' overdue';
}

const GOOD = ['Approved', 'Accepted', 'Done', 'Closed', 'Conforming', 'Dibayar', 'Selesai', 'PO Terbit', 'Serah Terima', 'Garansi', 'Diteruskan', 'Pemenang', 'LAYAK'];
const BAD = ['Returned', 'Rejected', 'Major findings', 'High', 'Dibatalkan', 'Batal', 'Gugur', 'TIDAK LAYAK'];
const WARN = ['Submitted', 'Pending', 'On hold', 'Open', 'Minor findings', 'Medium', 'Hold', 'Review', 'Evaluasi', 'Klarifikasi'];
const MUT = ['Working', 'Not started', 'Low', 'Belum Dibayar', 'Baru', 'Belum Mulai', 'Persiapan', 'Diundang', 'BELUM'];
const EN_ST = {
  Working: 'Working', Submitted: 'Awaiting verification', Returned: 'Returned for revision',
  Approved: 'Approved', Pending: 'Awaiting acceptance', Accepted: 'Accepted', Rejected: 'Rejected',
  Baru: 'New', Diteruskan: 'Forwarded', Selesai: 'Completed', Dibatalkan: 'Cancelled',
  'Belum Mulai': 'Not started', Proses: 'In progress', Review: 'In review', Hold: 'On hold',
  Persiapan: 'Preparing', 'Tender Berjalan': 'Tender open', Evaluasi: 'Evaluating',
  'PO Terbit': 'PO issued', Batal: 'Cancelled', Berjalan: 'In progress',
  'Serah Terima': 'Handed over', Garansi: 'Under warranty', Diundang: 'Invited',
  Menawar: 'Bid submitted', Klarifikasi: 'Clarification', Gugur: 'Disqualified',
  Pemenang: 'Winner', 'Belum Dibayar': 'Unpaid', Diajukan: 'Requested', Dibayar: 'Paid',
};
const en = (s) => EN_ST[s] || s;
const routeBadge = (r) => r.terima_status ? badge(r.terima_status) : h('span', { class: 'mut' }, 'Accepted (earlier request)');
const DESTSEC = { Engineering: 'ENGINEERING', Customize: 'ENGINEERING', Operations: 'OPERATION', Operasional: 'OPERATION', Procurement: 'PROCUREMENT', Project: 'PROJECT' };
const catLabel = (k) => ({ Dinas: 'Dinas', PIC: 'PIC Dinas', 'Tujuan PPC': 'PPC Destination', 'Kategori Vendor': 'Vendor Category' })[k] || String(k).replace(/^Tahapan (.+)$/, '$1 Stages').replace(/^Dokumen (.+)$/, '$1 Documents');
const bcls = (s) => GOOD.includes(s) ? 'ok' : BAD.includes(s) ? 'bad' : WARN.includes(s) ? 'warn' : MUT.includes(s) ? 'mut' : 'pri';
const badge = (s) => h('span', { class: 'badge ' + bcls(s) }, s === 'BELUM' ? 'Not rated yet' : s === 'LAYAK' ? 'Eligible' : s === 'TIDAK LAYAK' ? 'Not eligible' : (en(s) || '–'));
const bar = (p) => { p = Math.max(0, Math.min(100, Number(p) || 0)); return h('div', { class: 'pc' }, h('div', { class: 'bar' + (p >= 100 ? ' ok' : '') }, h('i', { style: `width:${p}%` })), h('span', {}, p + '%')); };
const vname = (id) => { const v = (B.refs.vendors || []).find((x) => x.id === id); return v ? v.nama : (id || '–'); };
const scoreBadge = (v) => v == null || v === '' ? h('span', { class: 'mut' }, '–') : h('span', { class: 'badge ' + (Number(v) >= Number(B.refs.settings.ambang_layak) ? 'ok' : 'bad') }, Number(v).toFixed(1) + '%');
function toast(msg, bad) { const t = h('div', { class: bad ? 'bad' : '' }, msg); $('#toast').append(t); setTimeout(() => t.remove(), bad ? 6000 : 2800); }
const btn = (l, fn, cls) => h('button', { class: 'btn ' + (cls || ''), onclick: fn }, l);
const act = (fn) => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message, 1); } };
const head = (t, sub, right) => h('div', { class: 'pg-h' }, h('div', {}, h('h2', {}, t), sub ? h('div', { class: 'mut' }, sub) : null), right);

async function loadRefs() { B.refs = await api('refs'); }

function modal(title, body, opt) {
  opt = opt || {};
  const bg = h('div', { class: 'mbg', onclick: (e) => { if (e.target === bg) close(); } });
  const m = h('div', { class: 'modal' + (opt.wide ? ' wide' : ''), role: 'dialog', 'aria-label': title },
    h('div', { class: 'mh' }, h('b', {}, title), h('button', { class: 'x', onclick: close, 'aria-label': 'Close' }, '✕')),
    h('div', { class: 'mb' }, body),
    opt.foot ? h('div', { class: 'mf' }, opt.foot) : null);
  bg.append(m);
  document.body.append(bg);
  function close() { bg.remove(); }
  return { close, el: m };
}

function ask(msg) {
  return new Promise((res) => {
    const m = modal('Please confirm', h('p', {}, msg), {
      foot: [
        h('button', { class: 'btn', onclick: () => { m.close(); res(false); } }, 'Cancel'),
        h('button', { class: 'btn danger', onclick: () => { m.close(); res(true); } }, 'Yes, continue'),
      ],
    });
  });
}

/* =============== SKOR VENDOR (sama dengan server) =============== */
function calcScore(v) {
  const s = B.refs.settings;
  const g = (l) => {
    let w = 0, t = 0;
    l.forEach((k) => {
      const x = Number(v[k]);
      if (v[k] !== '' && v[k] != null && x >= 1 && x <= 5) {
        const wk = +s['w_' + k] || 0;
        w += wk;
        t += (wk * x) / 5 * 100;
      }
    });
    return w ? Math.round((t / w) * 10) / 10 : null;
  };
  const T = g(TECH), N = g(NONT), gt = +s.bobot_teknis, gn = +s.bobot_nonteknis;
  const tot = (T != null && N != null) ? (T * gt + N * gn) / (gt + gn) : (T != null ? T : N);
  return { T, N, tot: tot == null ? null : Math.round(tot * 10) / 10 };
}

/* =============== FORM BUILDER =============== */
function optsFor(f, V, ctx) {
  const R = B.refs;
  let o = [];
  if (f.opts) o = f.opts.map((x) => Array.isArray(x) ? { v: x[0], l: x[1] } : { v: x, l: en(x) });
  if (f.opts && V[f.k] && !o.some((x) => x.v === V[f.k])) o.push({ v: V[f.k], l: V[f.k] });
  else if (f.src) {
    const [a, b] = f.src.split(':');
    if (a === 'master') {
      let m = R.master[b] || [];
      if (f.dep) m = m.filter((x) => x.parent === V[f.dep]);
      o = m.map((x) => ({ v: x.nilai, l: x.nilai }));
    } else if (a === 'users') {
      o = (R.users[b] || []).map((n) => ({ v: n, l: n }));
    } else if (a === 'ref') {
      const match = (x) => !f.where || Object.keys(f.where).every((k) => {
        const w = f.where[k];
        return w === '*' ? !!x[k] : Array.isArray(w) ? w.includes(x[k]) : x[k] === w;
      });
      o = (R[b] || []).filter(match).map((x) => ({ v: x.id, l: (x.no ? x.no + ' — ' : '') + x.nama }));
      const cur = V[f.k];
      if (cur && !o.some((x) => x.v === cur)) {
        const x = (R[b] || []).find((y) => y.id === cur);
        if (x) o.push({ v: x.id, l: (x.no ? x.no + ' — ' : '') + x.nama });
      }
    } else if (a === 'vendors' || a === 'invited') {
      let L = R.vendors.filter((v) => v.aktif === 'Y');
      if (a === 'invited') {
        const ids = (V.vendor_diundang !== undefined ? V.vendor_diundang : (ctx && ctx.invited) || '').split(',').filter(Boolean);
        L = R.vendors.filter((v) => ids.includes(v.id));
      }
      o = L.map((v) => ({
        v: v.id,
        l: v.nama + ' · ' + (v.total != null ? v.total + '%' : 'not rated yet') + (v.status === 'TIDAK LAYAK' ? ' · Not eligible' : ''),
        dis: f.t === 'multi' && v.status === 'TIDAK LAYAK' && B.user.role !== 'ADMIN',
      }));
    }
  }
  return o;
}

function buildForm(fields, init, ctx) {
  ctx = ctx || {};
  const V = Object.assign({}, init || {});
  const root = h('div', { class: 'fg' });
  const C = {};
  const all = () => Object.values(C).forEach((c) => c.refresh && c.refresh());
  const set = (k, v) => { V[k] = v; if (C[k] && C[k].set) C[k].set(v); };
  const changed = (k) => { if (ctx.onChange) ctx.onChange(k, V, set, ctx); all(); };

  fields.forEach((f) => {
    if (f.grp) root.append(h('div', { class: 'full sec' }, f.grp));
    const t = f.t || 'text';
    const full = f.full || t === 'textarea' || t === 'multi';
    const lab = h('label', { class: 'f' + (full ? ' full' : '') }, h('span', { class: 'lb' }, f.l + (f.req ? ' *' : '')));
    const c = {};
    if (t === 'select') {
      const s = h('select');
      let sig = '';
      if ((f.lock && !isMgrOf(f.lock)) || (f.lockEdit && !ctx.isNew && !isMgrOf(f.lockEdit))) {
        s.disabled = true;
        s.title = 'Only a manager can change this';
      }
      c.refresh = () => {
        const o = optsFor(f, V, ctx);
        const g = JSON.stringify(o);
        if (g !== sig) {
          sig = g;
          s.innerHTML = '';
          if (!f.nb) s.append(h('option', { value: '' }, '— select —'));
          o.forEach((x) => s.append(h('option', { value: x.v, disabled: x.dis }, x.l)));
        }
        if (f.nb && (V[f.k] == null || V[f.k] === '') && o.length && !o.some((x) => x.v === '')) V[f.k] = o[0].v;
        if (f.def === 'me' && V[f.k] == null && o.some((x) => x.v === B.user.nama)) V[f.k] = B.user.nama;
        const cur = V[f.k] == null ? '' : String(V[f.k]);
        s.value = cur;
        if (s.value !== cur) { V[f.k] = ''; s.value = ''; }
      };
      s.onchange = () => { V[f.k] = s.value; changed(f.k); };
      lab.append(s);
    } else if (['text', 'date', 'number', 'pass'].includes(t)) {
      const i = h('input', {
        type: t === 'pass' ? 'password' : t,
        placeholder: f.ph || '',
        step: t === 'number' ? 'any' : null,
        min: t === 'number' ? '0' : null,
        autocomplete: t === 'pass' ? 'new-password' : 'off',
        inputmode: t === 'number' ? 'decimal' : null,
      });
      i.value = V[f.k] == null ? '' : V[f.k];
      i.oninput = () => { V[f.k] = i.value; changed(f.k); };
      c.set = (v) => { i.value = v == null ? '' : v; };
      if (f.peek && ctx.isNew) api('peekNo').then((n) => { i.placeholder = 'Leave blank for auto-number (next: ' + n + ')'; }).catch(() => {});
      lab.append(i);
      if (f.dl) {
        const id = 'dl' + Math.random().toString(36).slice(2);
        const dlEl = h('datalist', { id });
        let sg = '';
        i.setAttribute('list', id);
        lab.append(dlEl);
        c.refresh = () => {
          const l = f.dl(V);
          const g = JSON.stringify(l);
          if (g !== sg) {
            sg = g;
            dlEl.innerHTML = '';
            l.forEach((x) => dlEl.append(h('option', { value: x })));
          }
        };
      }
    } else if (t === 'textarea') {
      const i = h('textarea', { rows: 3 });
      i.value = V[f.k] == null ? '' : V[f.k];
      i.oninput = () => { V[f.k] = i.value; };
      c.set = (v) => { i.value = v == null ? '' : v; };
      lab.append(i);
    } else if (t === 'multi') {
      const box = h('div', { class: 'chk' });
      let sig = '';
      c.refresh = () => {
        const o = optsFor(f, V, ctx);
        const g = JSON.stringify(o);
        if (g === sig) return;
        sig = g;
        box.innerHTML = '';
        const sel = new Set((V[f.k] || '').split(',').filter(Boolean));
        if (!o.length) box.append(h('span', { class: 'mut sm' }, 'No vendors yet. Type a vendor name below and click Add vendor.'));
        o.forEach((x) => {
          const cb = h('input', { type: 'checkbox', checked: sel.has(x.v), disabled: x.dis });
          cb.onchange = () => {
            const cur = new Set((V[f.k] || '').split(',').filter(Boolean));
            cb.checked ? cur.add(x.v) : cur.delete(x.v);
            V[f.k] = [...cur].join(',');
            changed(f.k);
          };
          box.append(h('label', { class: 'cb' + (x.dis ? ' dis' : '') }, cb, h('span', {}, x.l)));
        });
      };
      lab.append(box);
      if (f.addNew && B.perms.vendors.write) {
        const ni = h('input', { placeholder: 'Type the name of a vendor joining this tender' });
        const nbtn = h('button', {
          type: 'button',
          class: 'btn',
          onclick: act(async () => {
            const nm = ni.value.trim();
            if (!nm) return toast('Please enter a vendor name first', 1);
            let v = B.refs.vendors.find((x) => x.nama.toLowerCase() === nm.toLowerCase());
            if (v && v.aktif !== 'Y') return toast('This vendor is inactive. Reactivate it under Vendor Performance › Vendor Master.', 1);
            if (v && v.status === 'TIDAK LAYAK' && B.user.role !== 'ADMIN') return toast('This vendor is rated Not Eligible. Please contact an administrator.', 1);
            if (!v) {
              nbtn.disabled = true;
              try {
                const r = await api('save', { ent: 'vendors', data: { nama: nm, aktif: 'Y' } });
                await loadRefs();
                v = { id: r.id };
                toast('New vendor added');
              } finally { nbtn.disabled = false; }
            }
            const cur = new Set((V[f.k] || '').split(',').filter(Boolean));
            cur.add(v.id);
            V[f.k] = [...cur].join(',');
            ni.value = '';
            sig = '';
            changed(f.k);
          }),
        }, '＋ Add vendor');
        ni.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); nbtn.click(); } });
        lab.append(h('div', { style: 'display:flex;gap:8px;margin-top:6px' }, ni, nbtn));
      }
    } else if (t === 'auto') {
      const out = h('div', { class: 'out' });
      c.refresh = () => {
        const r = f.fn(V);
        out.textContent = '';
        out.append(r && r.nodeType ? r : String(r == null ? '' : r));
      };
      lab.append(out);
    }
    if (f.show) {
      const prev = c.refresh;
      c.refresh = () => { if (prev) prev(); lab.classList.toggle('hide', !f.show(V)); };
    }
    C[f.k] = c;
    root.append(lab);
  });
  all();

  const collect = () => {
    const o = {};
    for (const f of fields) {
      if ((f.t || 'text') === 'auto') continue;
      const raw = V[f.k] == null ? '' : String(V[f.k]);
      const v = f.t === 'pass' ? raw : raw.trim();
      if (f.req && !v) {
        toast(`"${f.l}" is required`, 1);
        return null;
      }
      o[f.k] = v;
    }
    return o;
  };
  return { el: root, collect, set, V };
}

/* =============== KONFIGURASI UI TIAP MODUL =============== */
const UI = {
  ppc: {
    title: 'PPC Dashboard', sub: 'Project requests from dinas, with their documents and where each one goes next.', single: 'Request', addLabel: 'New Request', detail: 1, tabs: ['docs', 'route', 'dispo'], upload: 1,
    cols: [['no_dokumen', 'Document No.'], ['nama_project', 'Project'], ['dinas', 'Dinas'], ['tgl_masuk', 'Incoming Letter', 'd'], ['tgl_target', 'Target', 'd'], ['tujuan', 'Forward to'], ['terima_status', 'Routing', 'b'], ['pic_internal', 'Assigned PIC'], ['status', 'Status', 'b']],
    fields: () => [
      { k: 'no_dokumen', l: 'Document No. (automatic)', t: 'auto', fn: (v) => v.no_dokumen || 'Generated automatically on save' },
      { k: 'nama_project', l: 'Project Name', req: 1, full: 1 },
      { k: 'no_surat', l: "Requester's Letter No." },
      { k: 'dinas', l: 'Dinas (requester)', t: 'select', src: 'master:Dinas', req: 1 },
      { k: 'pic_dinas', l: 'PIC Dinas (type a name or pick a suggestion)', ph: 'PIC Dinas name', dl: (V) => (B.refs.master.PIC || []).filter((x) => !V.dinas || x.parent === V.dinas).map((x) => x.nilai) },
      { k: 'tgl_masuk', l: 'Incoming Letter Date', t: 'date', req: 1 },
      { k: 'tgl_target', l: 'Target Completion', t: 'date' },
      { k: 'tujuan', l: 'Forward to', t: 'select', opts: ['Engineering', 'Operations', 'Procurement', 'Project', 'Others'], req: 1, lockEdit: 'ppc' },
      { k: 'pic_internal', l: 'Assigned PIC (internal staff)', t: 'select', src: 'users:PPC', def: 'me', lock: 'ppc' },
      { k: 'status', l: 'Status', t: 'select', opts: B.status.ppc, nb: 1 },
      { k: 'deskripsi', l: 'Request Description', t: 'textarea' }],
    sum: (r) => [['Dinas', r.dinas], ['PIC Dinas', r.pic_dinas], ['Assigned PIC (internal)', r.pic_internal], ['Forward to', r.tujuan], ['Routing', routeBadge(r)], ['Decision', r.terima_oleh ? r.terima_oleh + (r.terima_ts ? ' · ' + fmtD(r.terima_ts.slice(0, 10)) : '') + (r.terima_catatan ? ' — ' + r.terima_catatan : '') : '–', 1], ['Letter No.', r.no_surat], ['Incoming Letter', fmtD(r.tgl_masuk)], ['Target Completion', fmtD(r.tgl_target) + (r.tgl_target && !['Selesai', 'Diteruskan', 'Dibatalkan'].includes(r.status) ? ' · ' + sisa(r.tgl_target) : '')], ['Forward to', r.tujuan], ['Description', r.deskripsi, 1]],
    stat: () => B.status.ppc,
  },
  eng: {
    title: 'Engineering Dashboard', sub: 'Preparing tender documents: drawings, BoQ and cost estimates.', single: 'Tender Document', addLabel: 'New Tender Document', detail: 1, upd: 1, tabs: ['progress', 'dispo', 'verif', 'docs'],
    cols: [['no_tender', 'Tender No.'], ['nama_project', 'Project'], ['engineer', 'Engineer'], ['tgl_start', 'Start', 'd'], ['tgl_finish', 'Finish', 'd'], ['hari_kerja', 'Working Days'], ['progress', 'Progress', 'p'], ['status', 'Status', 'b']],
    fields: () => [
      { k: 'ppc_id', l: 'PPC Request Reference', t: 'select', src: 'ref:ppc', where: { tujuan: ['Engineering', 'Customize'], terima: ['Accepted', ''] }, req: 1, full: 1 },
      { k: 'engineer', l: 'Engineer in Charge', t: 'select', src: 'users:ENGINEERING', req: 1, def: 'me', lock: 'eng' },
      { k: 'no_tender', l: 'Tender Document No. (001/Code/Year/Rev.)', peek: 1, ph: 'Leave blank for auto-number' },
      { k: 'tgl_start', l: 'Target Start', t: 'date', req: 1 },
      { k: 'tgl_finish', l: 'Target Finish', t: 'date', req: 1 },
      { k: 'hari', l: 'Duration', t: 'auto', fn: (v) => v.tgl_start && v.tgl_finish ? (v.tgl_finish < v.tgl_start ? 'Finish date is before start date' : workdays(v.tgl_start, v.tgl_finish) + ' working days (excluding weekends and holidays)') : '–' },
      { k: 'estimasi_harga', l: 'Cost Estimate (Rp)', t: 'number' },
      { k: 'status', l: 'Status', t: 'select', opts: B.status.eng, nb: 1 },
      { k: 'deskripsi', l: 'Work Description', t: 'textarea' }],
    sum: (r) => [['Engineer', r.engineer], ['Start', fmtD(r.tgl_start)], ['Finish', fmtD(r.tgl_finish) + (r.status !== 'Selesai' ? ' · ' + sisa(r.tgl_finish) : '')], ['Duration', (r.hari_kerja || 0) + ' working days'], ['Cost Estimate', fmtRp(r.estimasi_harga)], ['Progress', bar(r.progress)], ['Description', r.deskripsi, 1]],
    stat: () => B.status.eng,
  },
  proc: {
    title: 'Procurement Dashboard', sub: 'Vendor tenders, bids, comparisons and winner selection.', single: 'Tender', addLabel: 'New Tender', detail: 1, upd: 1, tabs: ['offers', 'pay', 'progress', 'dispo', 'verif', 'docs'],
    cols: [['no_tender', 'Tender Document'], ['nama_project', 'Project'], ['procurement_pic', 'PIC'], ['tgl_tender', 'Tender Date', 'd'], ['pemenang', 'Winner', 'v'], ['nilai_po', 'PO Value', 'm'], ['status', 'Status', 'b']],
    fields: () => [
      { k: 'eng_id', l: 'Tender Document Reference (Engineering, status Completed)', t: 'select', src: 'ref:eng', where: { status: 'Selesai' }, full: 1 },
      { k: 'ppc_id', l: 'Or: PPC request forwarded directly to Procurement (no Engineering tender document)', t: 'select', src: 'ref:ppc', where: { tujuan: ['Procurement'], terima: ['Accepted', ''] }, full: 1, show: (V) => !V.eng_id },
      { k: 'procurement_pic', l: 'Procurement PIC', t: 'select', src: 'users:PROCUREMENT', req: 1, def: 'me', lock: 'proc' },
      { k: 'tgl_tender', l: 'Tender Date', t: 'date', req: 1 },
      { k: 'vendor_diundang', l: 'Invited Vendors', t: 'multi', src: 'vendors', req: 1, addNew: 1 },
      { k: 'ringkasan', l: 'Tender Process Summary', t: 'textarea' },
      { k: 'status', l: 'Status', t: 'select', opts: B.status.proc, nb: 1 },
      { k: 'pemenang', l: 'Winning Vendor', t: 'select', src: 'invited', grp: 'Winner Selection' },
      { k: 'nilai_po', l: 'PO Value (Rp)', t: 'number' },
      { k: 'no_po', l: 'No. PO' },
      { k: 'tgl_po', l: 'PO Date', t: 'date' },
      { k: 'tf_start', l: 'Time Frame Start', t: 'date' },
      { k: 'tf_finish', l: 'Time Frame End', t: 'date' },
      { k: 'durasi', l: 'Time Frame Duration', t: 'auto', fn: (v) => v.tf_start && v.tf_finish ? workdays(v.tf_start, v.tf_finish) + ' working days' : '–' }],
    sum: (r) => [['PIC', r.procurement_pic], ['Tender Date', fmtD(r.tgl_tender)], ['Tender Document', r.no_tender], ['Invited Vendors', (r.vendor_diundang || '').split(',').filter(Boolean).map(vname).join(', ') || '–', 1], ['Winner', r.pemenang ? vname(r.pemenang) : 'Not decided yet'], ['PO No. / Value', r.no_po ? r.no_po + ' · ' + fmtRp(r.nilai_po) : '–'], ['Time Frame', r.tf_start ? fmtD(r.tf_start) + ' → ' + fmtD(r.tf_finish) : '–'], ['Summary', r.ringkasan, 1]],
    stat: () => B.status.proc,
  },
  prj: {
    title: 'Project Dashboard', sub: 'Work execution, field progress, handover and warranty.', single: 'Project', addLabel: 'New Project', detail: 1, upd: 1, tabs: ['progress', 'dispo', 'pay', 'verif', 'docs', 'evals'],
    cols: [['no_po', 'No. PO'], ['nama_project', 'Project'], ['vendor', 'Vendor', 'v'], ['inspector', 'Inspector'], ['tgl_target', 'Target', 'd'], ['progress', 'Progress', 'p'], ['status', 'Status', 'b']],
    fields: () => [
      { k: 'proc_id', l: 'PO Reference (Procurement)', t: 'select', src: 'ref:proc', where: { pemenang: '*' }, full: 1 },
      { k: 'ppc_id', l: 'Or: PPC request forwarded directly to Project (no tender)', t: 'select', src: 'ref:ppc', where: { tujuan: ['Project'], terima: ['Accepted', ''] }, full: 1, show: (V) => !V.proc_id },
      { k: 'vendor', l: 'Vendor (direct requests only)', t: 'select', src: 'vendors', show: (V) => !V.proc_id },
      { k: 'no_po', l: 'PO / Contract No. (optional)', show: (V) => !V.proc_id },
      { k: 'info', l: 'Tender and vendor reference', t: 'auto', full: 1, fn: (v) => { const p = B.refs.proc.find((x) => x.id === v.proc_id); if (!p) return 'Select a PO, or choose a direct PPC request below'; const e = B.refs.eng.find((x) => x.id === p.eng_id); return `Tender ${e ? e.no : '–'} · Vendor ${vname(p.pemenang)} · PO ${p.no_po} · ${fmtRp(p.nilai_po)}`; } },
      { k: 'inspector', l: 'Inspector in Charge', t: 'select', src: 'users:PROJECT', req: 1, def: 'me', lock: 'prj' },
      { k: 'status', l: 'Status', t: 'select', opts: B.status.prj, nb: 1 },
      { k: 'tgl_mulai', l: 'Start Date', t: 'date' },
      { k: 'tgl_target', l: 'Target Completion', t: 'date' },
      { k: 'tgl_selesai', l: 'Work Completion Date', t: 'date' },
      { k: 'durasi', l: 'Target Duration', t: 'auto', fn: (v) => v.tgl_mulai && v.tgl_target ? workdays(v.tgl_mulai, v.tgl_target) + ' working days' : '–' },
      { k: 'tgl_serah_terima', l: 'Handover Date', t: 'date', grp: 'Handover and Warranty' },
      { k: 'garansi_bulan', l: 'Warranty Period (months)', t: 'number' },
      { k: 'garansi_akhir', l: 'Warranty Valid Until', t: 'auto', fn: (v) => v.tgl_serah_terima && v.garansi_bulan ? fmtD(addMonths(v.tgl_serah_terima, v.garansi_bulan)) : '–' },
      { k: 'catatan', l: 'Notes', t: 'textarea' }],
    onChange: (k, V, set) => {
      if (k === 'proc_id') {
        const p = B.refs.proc.find((x) => x.id === V.proc_id);
        if (p) { if (!V.tgl_mulai && p.tf_start) set('tgl_mulai', p.tf_start); if (!V.tgl_target && p.tf_finish) set('tgl_target', p.tf_finish); }
      }
    },
    sum: (r) => { const g = r.garansi_akhir; return [['No. PO', r.no_po], ['Vendor', vname(r.vendor)], ['Inspector', r.inspector], ['Started', fmtD(r.tgl_mulai)], ['Target', fmtD(r.tgl_target) + (!['Selesai', 'Serah Terima', 'Garansi'].includes(r.status) ? ' · ' + sisa(r.tgl_target) : '')], ['Completed', fmtD(r.tgl_selesai)], ['Handover', fmtD(r.tgl_serah_terima)], ['Warranty until', g ? fmtD(g) + (g < today() ? ' (expired)' : ' (active)') : '–'], ['Progress', bar(r.progress)], ['Notes', r.catatan, 1]]; },
    stat: () => B.status.prj,
  },
  ops: {
    title: 'Operations', sub: 'Field work orders with targets, assigned personnel and progress.', single: 'Work Order', addLabel: 'New Work Order', detail: 1, upd: 1, tabs: ['progress', 'dispo', 'insp', 'verif', 'docs'],
    cols: [['judul', 'Task'], ['lokasi', 'Location'], ['pic', 'Personnel'], ['tgl_target', 'Target', 'd'], ['prioritas', 'Priority', 'b'], ['progress', 'Progress', 'p'], ['status', 'Status', 'b']],
    fields: () => [
      { k: 'judul', l: 'Task Title', req: 1, full: 1, ph: 'e.g. Replace roof sheets at Hangar B' },
      { k: 'ppc_id', l: 'Linked PPC Request (optional)', t: 'select', src: 'ref:ppc', where: { tujuan: ['Operations', 'Operasional'], terima: ['Accepted', ''] }, full: 1 },
      { k: 'lokasi', l: 'Location', ph: 'Building / area / room' },
      { k: 'pic', l: 'Personnel in Charge', t: 'select', src: 'users:OPERATION', req: 1, def: 'me', lock: 'ops' },
      { k: 'tim', l: 'Team Members', ph: 'Names separated by commas', full: 1 },
      { k: 'prioritas', l: 'Priority', t: 'select', opts: ['Low', 'Medium', 'High'], nb: 1 },
      { k: 'status', l: 'Status', t: 'select', opts: B.status.ops, nb: 1 },
      { k: 'tgl_mulai', l: 'Start Date', t: 'date' },
      { k: 'tgl_target', l: 'Target Date', t: 'date', req: 1 },
      { k: 'durasi', l: 'Duration', t: 'auto', fn: (v) => v.tgl_mulai && v.tgl_target ? (v.tgl_target < v.tgl_mulai ? 'Target is before start' : workdays(v.tgl_mulai, v.tgl_target) + ' working days') : '–' },
      { k: 'deskripsi', l: 'Work Description / Scope', t: 'textarea' }],
    preset: () => ({ prioritas: 'Medium', status: 'Not started' }),
    sum: (r) => [['Linked request', r.nama_project || '–'], ['Location', r.lokasi], ['Personnel in charge', r.pic], ['Team', r.tim], ['Priority', badge(r.prioritas)], ['Start', fmtD(r.tgl_mulai)],
      ['Target', fmtD(r.tgl_target) + (r.status !== 'Done' && r.tgl_target ? ' · ' + sisa(r.tgl_target) : '')], ['Completed', fmtD(r.tgl_selesai)], ['Progress', bar(r.progress)], ['Scope', r.deskripsi, 1]],
    stat: () => B.status.ops,
  },
  insp: {
    title: 'Field Inspections', sub: 'Record site inspections with findings, photos, documents and follow-up actions.', single: 'Inspection', addLabel: 'New Inspection', detail: 1, tabs: ['docs'], fk: 'hasil',
    cols: [['tanggal', 'Date', 'd'], ['ref', 'Work Order'], ['lokasi', 'Location'], ['inspector', 'Inspector'], ['hasil', 'Result', 'b'], ['tl_target', 'Follow-up Due', 'd'], ['tl_status', 'Follow-up', 'b']],
    stat: () => ['Conforming', 'Minor findings', 'Major findings'],
    fields: () => [
      { k: 'ops_id', l: 'Related Work Order (optional)', t: 'select', src: 'ref:ops', full: 1 },
      { k: 'tanggal', l: 'Inspection Date', t: 'date', req: 1 },
      { k: 'lokasi', l: 'Location', req: 1, ph: 'Building / area / room' },
      { k: 'inspector', l: 'Inspector', t: 'select', src: 'users:OPERATION', req: 1, def: 'me' },
      { k: 'hasil', l: 'Result', t: 'select', opts: ['Conforming', 'Minor findings', 'Major findings'], req: 1 },
      { k: 'temuan', l: 'Findings (required when there are findings)', t: 'textarea' },
      { k: 'rekomendasi', l: 'Recommended Action', t: 'textarea' },
      { k: 'tl_target', l: 'Follow-up Due Date', t: 'date', show: (V) => V.hasil && V.hasil !== 'Conforming' },
      { k: 'tl_status', l: 'Follow-up Status', t: 'select', opts: ['Open', 'In progress', 'Closed'], show: (V) => V.hasil && V.hasil !== 'Conforming' }],
    preset: () => ({ tanggal: today() }),
    sum: (r) => [['Date', fmtD(r.tanggal)], ['Work order', r.ref || '–'], ['Location', r.lokasi], ['Inspector', r.inspector], ['Result', badge(r.hasil)],
      ['Follow-up', r.hasil === 'Conforming' ? 'Not needed' : (r.tl_status ? badge(r.tl_status) : '–')], ['Follow-up due', fmtD(r.tl_target)], ['Findings', r.temuan, 1], ['Recommended action', r.rekomendasi, 1]],
  },
  offers: {
    single: 'Vendor Bids',
    fields: () => [
      { k: 'vendor', l: 'Vendor', t: 'select', src: 'invited', req: 1, full: 1 },
      { k: 'status', l: 'Status', t: 'select', opts: B.status.offers, nb: 1 },
      { k: 'nilai', l: 'Bid Value (Rp)', t: 'number' },
      { k: 'tgl_penawaran', l: 'Bid Date', t: 'date' },
      { k: 'tgl_klarifikasi', l: 'Clarification Date', t: 'date' },
      { k: 'catatan', l: 'Bid / Clarification Notes', t: 'textarea' }],
  },
  pay: {
    single: 'Payment Term',
    onChange: (k, V, set) => {
      if (k === 'jenis' && (V.jenis === 'Retention' || V.jenis === 'Retensi')) {
        set('trigger', '100');
        if (!V.termin) set('termin', 'Retention / Warranty');
        if (!V.persen) set('persen', B.refs.settings.retensi_persen || '5');
      }
    },
    fields: () => [
      { k: 'jenis', l: 'Term Type', t: 'select', opts: [['Progress', 'Progress term (down payment, installment, final payment)'], ['Retention', 'Retention / warranty (held until work is 100% done and the warranty ends)']], nb: 1, full: 1 },
      { k: 'termin', l: 'Term Name', req: 1, ph: 'Down payment, Term 1, Term 2, Final payment…' },
      { k: 'persen', l: 'Share of PO Value (%)', t: 'number', req: 1 },
      { k: 'trigger', l: 'Required Project Progress (%) — use 0 for a down payment; retention is set to 100 automatically', t: 'number', req: 1 },
      { k: 'nilai', l: 'Payment Amount', t: 'auto', fn: (v) => { const p = B.refs.proc.find((x) => x.id === v.proc_id); return p && v.persen ? fmtRp(Math.round((Number(p.nilai_po) * Number(v.persen)) / 100)) : '–'; } },
      { k: 'status', l: 'Status', t: 'select', opts: B.status.pay, nb: 1 },
      { k: 'tgl_ajuan', l: 'Request Date', t: 'date' },
      { k: 'tgl_bayar', l: 'Paid Date', t: 'date' },
      { k: 'no_ref', l: 'Invoice / Transfer Proof No.' },
      { k: 'catatan', l: 'Notes', t: 'textarea' }],
  },
  evals: {
    title: 'Vendor Performance Reviews', single: 'Review', addLabel: 'Rate Vendor',
    cols: [['tanggal', 'Date', 'd'], ['nama_project', 'Project'], ['vendor', 'Vendor', 'v'], ['skor_teknis', 'Technical', 's'], ['skor_nonteknis', 'Non-technical', 's'], ['skor_total', 'Total', 's'], ['created_by', 'Reviewer']],
    fields: () => {
      const s = B.refs.settings, so = [['', 'N/A (no such work)'], ['5', '5 – Excellent'], ['4', '4 – Good'], ['3', '3 – Fair'], ['2', '2 – Poor'], ['1', '1 – Very poor']];
      return [
        { k: 'prj_id', l: 'Project', t: 'select', src: 'ref:prj', req: 1, full: 1 },
        { k: 'vend', l: 'Vendor', t: 'auto', fn: (v) => { const p = B.refs.prj.find((x) => x.id === v.prj_id); return p ? vname(p.vendor) : '–'; } },
        { k: 'tanggal', l: 'Review Date', t: 'date', req: 1 },
        ...TECH.map((k, i) => ({ k, l: `${LBL[k]} (weight ${s['w_' + k]}%)`, t: 'select', opts: so, nb: 1, grp: i === 0 ? `Technical Aspects — ${s.bobot_teknis}% of the total score` : null })),
        ...NONT.map((k, i) => ({ k, l: `${LBL[k]} (weight ${s['w_' + k]}%)`, t: 'select', opts: so, nb: 1, grp: i === 0 ? `Non-technical Aspects — ${s.bobot_nonteknis}% of the total score` : null })),
        { k: 'hasil', l: 'Review Result', t: 'auto', full: 1, grp: 'Result', fn: (v) => { const r = calcScore(v); if (r.tot == null) return 'Rate at least one aspect'; return `Technical ${r.T ?? '–'}% · Non-technical ${r.N ?? '–'}% · Total ${r.tot}% → ${r.tot >= +s.ambang_layak ? 'Eligible' : 'Not eligible'} (threshold ${s.ambang_layak}%)`; } },
        { k: 'catatan', l: 'Review Notes', t: 'textarea' }];
    },
  },
  vendors: {
    title: 'Vendor Master', single: 'Vendor', addLabel: 'New Vendor',
    cols: [['nama', 'Vendor Name'], ['kategori', 'Category'], ['kontak', 'Contact'], ['telp', 'Phone'], ['aktif', 'Status', 'y']],
    fields: () => [
      { k: 'nama', l: 'Vendor Name', req: 1, full: 1 },
      { k: 'kategori', l: 'Category', t: 'select', src: 'master:Kategori Vendor' },
      { k: 'aktif', l: 'Status', t: 'select', opts: [['Y', 'Active'], ['N', 'Inactive']], nb: 1 },
      { k: 'kontak', l: 'Contact Name' }, { k: 'telp', l: 'Phone' }, { k: 'email', l: 'Email' },
      { k: 'alamat', l: 'Address', t: 'textarea' }],
    preset: () => ({ aktif: 'Y' }),
  },
  users: {
    title: 'Users and Access Rights', sub: 'Administrators can open every menu. Other roles can only open their own module.', single: 'User', addLabel: 'New User',
    cols: [['username', 'Username'], ['nama', 'Name'], ['role', 'Role'], ['aktif', 'Status', 'y']],
    fields: () => [
      { k: 'username', l: 'Username', req: 1 }, { k: 'nama', l: 'Full Name', req: 1 },
      { k: 'role', l: 'Role', t: 'select', opts: [['ADMIN', 'ADMIN (all menus)'], ['PPC', 'PPC'], ['ENGINEERING', 'ENGINEERING'], ['PROCUREMENT', 'PROCUREMENT'], ['PROJECT', 'PROJECT'], ['OPERATION', 'OPERATION'], ['PPC_MGR', 'PPC MANAGER'], ['ENGINEERING_MGR', 'ENGINEERING MANAGER'], ['PROCUREMENT_MGR', 'PROCUREMENT MANAGER'], ['PROJECT_MGR', 'PROJECT MANAGER'], ['OPERATION_MGR', 'OPERATION MANAGER']], req: 1 },
      { k: 'aktif', l: 'Status', t: 'select', opts: [['Y', 'Active'], ['N', 'Inactive']], nb: 1 },
      { k: 'password', l: 'Password (fill in to set or change)', t: 'pass', full: 1, ph: 'At least 6 characters' }],
    preset: () => ({ aktif: 'Y' }),
  },
  master: {
    title: 'Dropdown Lists', sub: 'Customize your own dropdown lists, including work stages and their percentage weights.', single: 'Master Data', addLabel: 'Add Data', fk: 'kategori',
    cols: [['kategori', 'Category', 'c'], ['nilai', 'Value'], ['bobot', 'Weight (%)']],
    stat: () => B.refs.masterCats,
    fields: () => [
      { k: 'kategori', l: 'Category (pick an existing one or type a new name)', req: 1, full: 1, dl: () => B.refs.masterCats, ph: 'e.g. Dinas, Tujuan PPC, Kategori Vendor, Tahapan Engineering' },
      { k: 'nilai', l: 'Dropdown value', req: 1, full: 1 },
      { k: 'bobot', l: 'Stage Weight (%) — the weights of all stages in one category should add up to 100%', t: 'number', full: 1, show: (V) => /^Tahapan/.test(V.kategori || '') },
      { k: 'parent', l: 'Parent Dinas', t: 'select', src: 'master:Dinas', full: 1, show: (V) => V.kategori === 'PIC' }],
  },
  holidays: {
    title: 'Holidays', sub: 'These dates are not counted as working days.', single: 'Holiday', addLabel: 'Add Holiday',
    cols: [['tanggal', 'Date', 'd'], ['keterangan', 'Description']],
    fields: () => [{ k: 'tanggal', l: 'Date', t: 'date', req: 1 }, { k: 'keterangan', l: 'Description' }],
  },
};

const DOCKEY = { ppc: 'Dokumen PPC', eng: 'Dokumen Engineering', proc: 'Dokumen Procurement', offers: 'Dokumen Penawaran', prj: 'Dokumen Project', pay: 'Dokumen Pembayaran', ops: 'Dokumen Operations', insp: 'Dokumen Inspection' };
const docCats = (k) => { const l = (B.refs.master[DOCKEY[k]] || []).map((x) => x.nilai); return l.length ? l : B.doccat[k]; };
const CORE = ['ppc', 'eng', 'proc', 'prj', 'ops', 'insp', 'users'];
const PICF = { ppc: 'pic_internal', eng: 'engineer', proc: 'procurement_pic', prj: 'inspector', ops: 'pic' };
const SEC = { ppc: 'PPC', eng: 'ENGINEERING', proc: 'PROCUREMENT', prj: 'PROJECT', ops: 'OPERATION' };
const isMgrOf = (k) => B.user.role === 'ADMIN' || B.user.role === SEC[k] + '_MGR';
const VERIFK = ['eng', 'proc', 'prj', 'ops'];
const SECNAMES = { PPC: 'PPC', ENGINEERING: 'Engineering', PROCUREMENT: 'Procurement', PROJECT: 'Project', OPERATION: 'Operations' };
const MODL = { eng: 'Engineering', proc: 'Procurement', prj: 'Project', ops: 'Operations' };
const canWorkOn = (k, rec) => B.perms[k].write && (isMgrOf(k) || (!(VERIFK.includes(k) && rec.verif_status === 'Submitted') && (!rec[PICF[k]] || rec[PICF[k]] === B.user.nama)));
const roleLabel = (r) => r === 'ADMIN' ? 'Administrator' : String(r).replace('_MGR', ' Manager');
const canDel = (k) => k !== 'vendors' && (CORE.includes(k) ? B.user.role === 'ADMIN' : B.perms[k].write);

/* =============== FORM MODAL (tambah / ubah) =============== */
function openForm(k, rec, preset, after, ctx) {
  const U = UI[k];
  const F = buildForm(U.fields(), rec || Object.assign({}, U.preset ? U.preset() : {}, preset || {}), Object.assign({ isNew: !rec, onChange: U.onChange }, ctx || {}));
  let cat = null, fi = null;
  if (U.upload && B.perms[k].write) {
    const cats = docCats(k);
    cat = h('select', {}, cats.map((c) => h('option', { value: c }, c)));
    if (cats.includes('Request Letter')) cat.value = 'Request Letter';
    fi = h('input', { type: 'file', multiple: true });
    F.el.append(
      h('div', { class: 'full sec' }, 'Incoming Letter Documents'),
      h('label', { class: 'f' }, h('span', { class: 'lb' }, 'Document type'), cat),
      h('label', { class: 'f' }, h('span', { class: 'lb' }, 'Choose files (max 10 MB each, several allowed)'), fi)
    );
  }
  const save = h('button', {
    class: 'btn pri',
    onclick: act(async () => {
      const v = F.collect();
      if (!v) return;
      const files = fi ? [...fi.files] : [];
      const big = files.find((f) => f.size > 25 * 1048576);
      if (big) return toast(big.name + ' is too large', 1);
      save.disabled = true;
      try {
        const res = await api('save', { ent: k, data: Object.assign({}, preset || {}, rec ? { id: rec.id } : {}, v) });
        let fail = 0;
        for (const f of files) {
          try {
            toast('Uploading ' + f.name + '…');
            const pf = await prepFile(f);
            await api('docUpload', { modul: k, ref_id: res.id, kategori: cat.value, file: pf.blob, name: pf.name });
          } catch (e) { fail++; toast('Could not upload ' + f.name + ': ' + e.message, 1); }
        }
        toast(fail ? 'Saved, but ' + fail + ' document(s) failed to upload. Upload them again from the Documents tab.' : 'Saved', !!fail);
        m.close();
        patchLC(k, res);
        if (after) after(res);
        if (S.reload) S.reload();
        loadRefs().catch(() => {});
      } catch (e) { save.disabled = false; throw e; }
    }),
  }, 'Save');
  const foot = [h('button', { class: 'btn', onclick: () => m.close() }, 'Cancel'), save];
  if (rec && canDel(k)) {
    foot.unshift(h('button', {
      class: 'btn danger',
      onclick: act(async () => {
        if (!await ask('Delete this record? This cannot be undone.')) return;
        await api('remove', { ent: k, id: rec.id });
        toast('Deleted');
        m.close();
        patchLC(k, null, rec.id);
        if (after) after(null);
        if (S.reload) S.reload();
        loadRefs().catch(() => {});
      }),
    }, 'Delete'));
  }
  const m = modal((rec ? 'Edit ' : 'Add ') + U.single, F.el, { foot });
}

/* =============== HALAMAN ENTITAS =============== */
async function entityPage(k, p) {
  const U = UI[k], W = B.perms[k].write;
  let rows = [], q = '', st = '', mineOnly = false;
  const addBtn = W ? btn('＋ ' + U.addLabel, () => openForm(k, null, null, null), 'pri') : null;
  const inp = h('input', { class: 'srch', placeholder: 'Search…', 'aria-label': 'Search' });
  inp.oninput = () => { q = inp.value.toLowerCase(); draw(); };
  const sel = U.stat ? h('select', { 'aria-label': 'Filter by status' }, h('option', { value: '' }, U.fk === 'hasil' ? 'All results' : U.fk ? 'All categories' : 'All statuses'), U.stat().map((s) => h('option', { value: s }, U.fk ? catLabel(s) : en(s)))) : null;
  if (sel) sel.onchange = () => { st = sel.value; draw(); };
  const mc = h('input', { type: 'checkbox' });
  mc.onchange = () => { mineOnly = mc.checked; draw(); };
  const mineLbl = PICF[k] && W ? h('label', { class: 'cb' }, mc, h('span', {}, 'Assigned to me')) : null;
  const box = h('div');
  p.append(head(U.title, U.sub, addBtn), h('div', { class: 'tool' }, inp, sel, mineLbl), box);
  const cell = (r, c) => {
    const v = r[c[0]], t = c[2];
    return t === 'd' ? fmtD(v) : t === 'b' ? badge(v) : t === 'm' ? fmtRp(v) : t === 'p' ? bar(v) : t === 'v' ? (v ? vname(v) : '–') : t === 'y' ? (v === 'Y' ? 'Active' : 'Inactive') : t === 'c' ? catLabel(v) : t === 's' ? scoreBadge(v) : (v === '' || v == null ? '–' : v);
  };
  function draw() {
    const list = rows.slice().reverse().filter((r) => (!st || r[U.fk || 'status'] === st) && (!mineOnly || r[PICF[k]] === B.user.nama) && (!q || Object.values(r).join(' ').toLowerCase().includes(q) || (r.vendor && vname(r.vendor).toLowerCase().includes(q))));
    box.innerHTML = '';
    if (!list.length) return box.append(h('div', { class: 'empty card' }, rows.length ? 'No records match your search.' : `No records yet. ${W ? 'Click “' + U.addLabel + '” to get started.' : ''}`));
    box.append(h('div', { class: 'tw' }, h('table', { class: 'tbl' },
      h('thead', {}, h('tr', {}, U.cols.map((c) => h('th', {}, c[1])), U.upd ? h('th', {}, '') : null)),
      h('tbody', {}, list.map((r) => h('tr', {
        tabindex: 0,
        onclick: () => U.detail ? openDetail(k, r) : openForm(k, r, null, null),
        onkeydown: (e) => { if (e.key === 'Enter') e.target.click(); },
      }, U.cols.map((c) => h('td', { 'data-label': c[1] }, cell(r, c))), U.upd ? h('td', { 'data-label': 'Action' }, btn('Update progress', (e) => { e.stopPropagation(); openDetail(k, r); }, 'sm')) : null))))));
  }
  const my = S.nav;
  async function load() {
    const args = { ent: k }, key = lkey(args), hit = LC[key];
    if (hit) { rows = hit; draw(); } else box.innerHTML = '<div class="pad mut">Loading…</div>';
    try {
      const d = await api('list', args), same = hit && JSON.stringify(hit) === JSON.stringify(d);
      LC[key] = d;
      if (!same && S.nav === my) { rows = d; draw(); }
    } catch (e) { if (!hit) box.innerHTML = ''; toast(e.message, 1); }
  }
  S.reload = load;
  await load();
}

/* =============== STEPPER ALUR PROJECT =============== */
function stepper(c) {
  const P = c.ppc, E = c.eng[c.eng.length - 1], R = c.proc[c.proc.length - 1], J = c.prj[c.prj.length - 1];
  const nInv = R ? (R.vendor_diundang || '').split(',').filter(Boolean).length : 0;
  const steps = [
    ['PPC', P, P.status, [P.dinas, 'Target ' + fmtD(P.tgl_target), 'To ' + P.tujuan]],
    ['Engineering', E, E && E.status, E && [E.no_tender, 'PIC ' + E.engineer, fmtD(E.tgl_start) + ' → ' + fmtD(E.tgl_finish)], E && E.progress],
    ['Procurement', R, R && R.status, R && [nInv + ' vendors invited', R.pemenang ? 'Winner: ' + vname(R.pemenang) : 'No winner yet', R.nilai_po ? fmtRp(R.nilai_po) : ''], R && R.progress],
    ['Project', J, J && J.status, J && [vname(J.vendor), 'Inspector ' + J.inspector, fmtD(J.tgl_mulai) + ' → ' + fmtD(J.tgl_target)], J && J.progress],
  ];
  return h('div', { class: 'steps' }, steps.map(([n, it, st, lines, pr]) => h('div', { class: 'step ' + (it ? bcls(st) : 'none') },
    h('div', { class: 'sn' }, n),
    it ? [badge(st), ...lines.filter(Boolean).map((x) => h('div', { class: 'sm' }, x)), pr != null && pr !== '' ? bar(pr) : null] : h('div', { class: 'sm mut' }, 'Not started'))));
}

/* =============== DETAIL MODUL =============== */
async function openById(k, id) { const r = (await api('list', { ent: k, filter: { id } }))[0]; if (r) openDetail(k, r); }
async function openDetail(k, rec) {
  const U = UI[k], W = B.perms[k].write;
  let tab = U.tabs[0];
  const body = h('div');
  const m = modal(rec.nama_project || rec.judul || rec.lokasi, body, { wide: true });
  const TAB = { verif: 'Verification log', route: 'Routing history', dispo: 'Disposition', insp: 'Inspections', pay: 'Vendor Payments', progress: 'Daily Progress', docs: 'Documents', offers: 'Vendor Bids', evals: 'Vendor Reviews' };
  let first = true;
  async function draw() {
    if (!first) {
      try { rec = (await api('list', { ent: k, filter: { id: rec.id } }))[0]; } catch (e) { m.close(); return toast(e.message, 1); }
    }
    first = false;
    if (!rec) return m.close();
    body.innerHTML = '';
    const Wp = canWorkOn(k, rec), acts = h('div', { class: 'acts' });
    if (k === 'ppc' || (rec.ppc_id && k !== 'insp')) acts.append(btn('▣ Report', () => openReport(k === 'ppc' ? rec.id : rec.ppc_id)));
    if (k === 'ppc' && isMgrOf('ppc')) acts.append(btn('⇢ Forward…', () => routeDialog(rec, 'forward', () => { draw(); if (S.reload) S.reload(); }), 'pri'));
    if (PICF[k] && isMgrOf(k)) acts.append(btn('➜ Assign', () => openAssign(k, rec, () => { draw(); if (S.reload) S.reload(); }), 'pri'));
    if (Wp) acts.append(btn('✎ Edit', () => openForm(k, rec, null, () => draw())));
    if (k === 'eng' && Wp) acts.append(btn('↻ New revision', act(async () => { if (!await ask('Increase the revision number of this tender document?')) return; const n = await api('newRevision', { id: rec.id }); toast('Revision: ' + n); draw(); if (S.reload) S.reload(); })));
    if (['ppc', 'eng', 'proc', 'prj', 'ops'].includes(k) && B.user.role === 'ADMIN') {
      acts.append(btn('Delete…', () => purgeDialog(k, rec, () => { m.close(); if (S.reload) S.reload(); }), 'danger'));
    } else if (B.user.role === 'ADMIN') {
      acts.append(btn('Delete', act(async () => {
        if (!await ask('Delete this record together with its progress and documents?')) return;
        await api('remove', { ent: k, id: rec.id });
        toast('Deleted');
        m.close();
        patchLC(k, null, rec.id);
        if (S.reload) S.reload();
        loadRefs().catch(() => {});
      }), 'danger'));
    }
    body.append(h('div', { class: 'dh' }, h('div', {}, h('b', {}, rec.no_dokumen || rec.no_tender || rec.no_po || ''), ' ', rec.status ? badge(rec.status) : null), acts));
    if (PICF[k] && W && !Wp) {
      body.append(h('div', { class: 'badge warn', style: 'white-space:normal;margin:8px 0' }, rec.verif_status === 'Submitted' ? 'Submitted for verification. It is locked until your manager approves or returns it.' : 'Assigned to ' + rec[PICF[k]] + '. Only this person or a manager can update it.'));
    }
    if (VERIFK.includes(k)) body.append(verifBar(k, rec, () => { draw(); if (S.reload) S.reload(); }));
    const cb = h('div');
    body.append(cb);
    if (!['ops', 'insp'].includes(k) && (k === 'ppc' || rec.ppc_id)) {
      api('chain', { ppc_id: k === 'ppc' ? rec.id : rec.ppc_id }).then((c) => cb.append(stepper(c))).catch(() => {});
    }
    body.append(h('div', { class: 'sg' }, U.sum(rec).map(([l, v, w]) => h('div', { class: w ? 'w' : '' }, h('b', {}, l), v == null || v === '' ? '–' : v))));
    const tabs = h('div', { class: 'tabs', role: 'tablist' }, U.tabs.filter((t) => t !== 'pay' || (B.perms.pay.read && (k === 'proc' || rec.proc_id))).map((t) => h('button', { class: t === tab ? 'on' : '', role: 'tab', onclick: () => { tab = t; draw(); } }, TAB[t])));
    const panel = h('div');
    body.append(tabs, panel);
    try {
      if (tab === 'progress') await progPanel(k, rec, Wp, panel, () => { draw(); if (S.reload) S.reload(); });
      else if (tab === 'docs') await docsPanel(k, rec.id, Wp, panel);
      else if (tab === 'offers') await offersPanel(rec, Wp, panel);
      else if (tab === 'route') await routePanel(rec, panel);
      else if (tab === 'verif') await verifPanel(k, rec, panel);
      else if (tab === 'dispo') await dispoPanel(k, rec, panel);
      else if (tab === 'evals') await evalsPanel(rec, panel);
      else if (tab === 'insp') await inspPanel(rec, panel);
      else if (tab === 'pay') await payPanel(k === 'proc' ? rec.id : rec.proc_id, panel);
    } catch (e) { toast(e.message, 1); }
  }
  await draw();
}

/* =============== ROUTING, INBOX, VERIFIKASI, DISPOSISI =============== */
function routeDialog(p, mode, after) {
  const T = { accept: 'Accept request', reject: 'Reject request', redirect: 'Redirect to another section', forward: 'Forward request' }[mode];
  const dest = ['Engineering', 'Operations', 'Procurement', 'Project', 'Others'].filter((x) => x !== p.tujuan);
  const fields = [];
  if (mode === 'redirect' || mode === 'forward') fields.push({ k: 'tujuan', l: 'Forward to', t: 'select', opts: dest, req: 1, full: 1 });
  fields.push({ k: 'note', l: mode === 'reject' ? 'Reason for rejecting (required)' : 'Note (optional)', t: 'textarea', req: mode === 'reject', ph: mode === 'reject' ? 'Why can this section not take the request? What is missing?' : 'Instructions or context for the next person' });
  const F = buildForm(fields, {}, { isNew: true });
  const go_ = btn(mode === 'reject' ? 'Reject' : mode === 'accept' ? 'Accept' : 'Forward', act(async () => {
    const v = F.collect();
    if (!v) return;
    await api('route', { ppc_id: p.id, action: mode === 'redirect' ? 'forward' : mode, tujuan: v.tujuan, note: v.note });
    toast(mode === 'accept' ? 'Request accepted' : mode === 'reject' ? 'Request rejected and returned' : 'Request forwarded');
    m.close();
    loadRefs().catch(() => {});
    if (after) after();
  }), mode === 'reject' ? 'danger' : 'pri');
  const m = modal(T + ' — ' + p.nama_project, F.el, { foot: [btn('Cancel', () => m.close()), go_] });
}

async function routePanel(rec, box) {
  const L = await api('routeList', { ppc_id: rec.id });
  box.innerHTML = '';
  box.append(L.length ? h('ul', { class: 'tl' }, L.map((x) => h('li', {},
    h('div', {}, h('b', {}, fmtD(x.ts.slice(0, 10))), ' ', h('span', { class: 'badge pri' }, x.aksi), ' ', h('span', { class: 'mut sm' }, x.dari + ' → ' + x.tujuan)),
    x.catatan ? h('div', {}, x.catatan) : null)))
    : h('div', { class: 'empty' }, 'No routing history yet.'));
}

function openIncoming(x, after) {
  const body = h('div'), me = B.user.role, sec = DESTSEC[x.tujuan], destMgr = me === 'ADMIN' || (sec && me === sec + '_MGR'), ppcMgr = me === 'ADMIN' || me === 'PPC_MGR';
  body.append(h('div', { class: 'dh' }, h('div', {}, h('b', {}, x.no), ' ', badge(x.terima_status))),
    h('div', { class: 'sg' }, [['Dinas', x.dinas], ['PIC Dinas', x.pic_dinas], ['Forward to', x.tujuan], ['Incoming letter', fmtD(x.tgl_masuk)], ['Target', fmtD(x.tgl_target)], ['Forwarded by', x.dari + ' · ' + fmtD((x.dari_ts || '').slice(0, 10))],
      ['Description', x.deskripsi, 1], ['Note from sender', x.dari_note, 1], ['Last decision', x.terima_oleh ? x.terima_oleh + (x.terima_catatan ? ' — ' + x.terima_catatan : '') : '', 1]].map(([l, v, w]) => h('div', { class: w ? 'w' : '' }, h('b', {}, l), v || '–'))));
  const docs = h('div');
  body.append(h('h4', { style: 'margin:6px 0' }, 'Letters and attachments'), docs);
  docsPanel('ppc', x.id, false, docs).catch(() => {});
  const foot = [btn('Close', () => m.close())], done = () => { m.close(); if (after) after(); };
  if (destMgr && x.terima_status === 'Pending') foot.push(btn('Redirect…', () => routeDialog(x, 'redirect', done)), btn('Reject…', () => routeDialog(x, 'reject', done), 'danger'), btn('Accept', () => routeDialog(x, 'accept', done), 'pri'));
  else if (ppcMgr && x.terima_status === 'Rejected') foot.push(btn('Re-forward…', () => routeDialog(x, 'forward', done), 'pri'));
  const m = modal('Request — ' + x.nama, body, { wide: true, foot });
}

function incCard(x, after) {
  const me = B.user.role, sec = DESTSEC[x.tujuan], destMgr = me === 'ADMIN' || (sec && me === sec + '_MGR');
  return h('div', { class: 'card', style: 'display:flex;gap:14px;align-items:center;justify-content:space-between;flex-wrap:wrap' },
    h('div', { style: 'min-width:240px;flex:1' }, h('b', {}, x.nama), h('div', { class: 'mut sm' }, `${x.no} · ${x.dinas}${x.pic_dinas ? ' · PIC ' + x.pic_dinas : ''}`),
      h('div', { class: 'sm', style: 'margin-top:4px' }, `Forward to ${x.tujuan} · from ${x.dari}${x.tgl_target ? ' · target ' + fmtD(x.tgl_target) : ''}`),
      x.dari_note ? h('div', { class: 'sm mut' }, '“' + x.dari_note + '”') : null,
      x.terima_status === 'Rejected' ? h('div', { class: 'sm', style: 'color:var(--bad)' }, `Rejected by ${x.terima_oleh}: ${x.terima_catatan}`) : null),
    h('div', { class: 'acts' }, badge(x.terima_status),
      btn('Details', () => openIncoming(x, after), 'sm'),
      destMgr && x.terima_status === 'Pending' ? [btn('Reject…', () => routeDialog(x, 'reject', after), 'sm'), btn('Accept', () => routeDialog(x, 'accept', after), 'sm')] : null));
}

async function pageIncoming(p) {
  const box = h('div', { class: 'grid' });
  p.append(head('Manager Inbox', 'Work waiting for your verification, handovers from other managers, and requests forwarded to your section.', btn('↻ Refresh', () => go('incoming'))), box);
  const all = await api('inbox'), d = all.routing, v = all.verify, after = () => go('incoming'), mgrAll = B.user.role === 'PPC_MGR' || B.user.role === 'ADMIN';
  const part = (title, list, empty, mk) => { box.append(h('h3', { style: 'margin-top:8px' }, `${title} (${list.length})`)); list.length ? list.forEach((x) => box.append(mk(x))) : box.append(h('div', { class: 'mut sm' }, empty)); };
  part('Work waiting for your verification', v.submitted, 'Nothing to verify right now.', (x) => verCard(x, 'submitted', after));
  part('Handovers waiting for your acceptance', v.handovers, 'No handovers waiting.', (x) => verCard(x, 'handover', after));
  if (v.rejected.length) part('Your handovers that were rejected', v.rejected, '', (x) => verCard(x, 'rejected', after));
  part(mgrAll ? 'PPC requests waiting for the receiving manager' : 'PPC requests waiting for your decision', d.pending, 'Nothing is waiting.', (x) => incCard(x, after));
  if (mgrAll) part('Rejected PPC requests, need re-forwarding', d.rejected, 'No rejected requests.', (x) => incCard(x, after));
  if (d.decided.length) part('Recent PPC decisions', d.decided, '', (x) => incCard(x, after));
}

function verCard(x, kind, after) {
  const acts = h('div', { class: 'acts' }), open = () => openById(x.modul, x.id);
  if (kind === 'submitted') acts.append(btn('Open', act(open), 'sm'), btn('Return…', () => verifDialog(x.modul, x, 'return', after), 'sm'), btn('Approve', () => verifDialog(x.modul, x, 'approve', after), 'sm'), btn('Approve & hand over…', () => verifDialog(x.modul, x, 'approve_ho', after), 'sm'));
  else if (kind === 'handover') acts.append(btn('Reject…', () => verifDialog(x.modul, x, 'ho_reject', after), 'sm'), btn('Accept', () => verifDialog(x.modul, x, 'ho_accept', after), 'sm'));
  else acts.append(btn('Open', act(open), 'sm'));
  const note = kind === 'submitted' ? (x.verif_note ? `${x.verif_by}: “${x.verif_note}”` : `Submitted by ${x.verif_by || x.pic}`)
    : kind === 'handover' ? `Handed over by ${x.ho_by} (${MODL[x.modul]})${x.ho_note ? ' — “' + x.ho_note + '”' : ''}` : `Rejected by ${x.ho_to ? SECNAMES[x.ho_to] : ''} manager: ${x.ho_note || ''}`;
  return h('div', { class: 'card', style: 'display:flex;gap:14px;align-items:center;justify-content:space-between;flex-wrap:wrap' },
    h('div', { style: 'min-width:240px;flex:1' }, h('b', {}, x.nama), h('div', { class: 'mut sm' }, `${MODL[x.modul]} · PIC ${x.pic || '–'}${x.target ? ' · due ' + fmtD(x.target) : ''}`), bar(x.progress), h('div', { class: 'sm', style: 'margin-top:4px' }, note)), acts);
}

function verifDialog(k, rec, mode, after) {
  const T = { submit: 'Submit for verification', return: 'Return to PIC', approve: 'Approve', approve_ho: 'Approve and hand over', handover: 'Hand over to another section', ho_accept: 'Accept handover', ho_reject: 'Reject handover' }[mode];
  const needNote = mode === 'return' || mode === 'ho_reject', fields = [];
  if (mode === 'approve_ho' || mode === 'handover') fields.push({ k: 'to', l: 'Hand over to (section)', t: 'select', opts: Object.keys(SECNAMES).filter((x) => x !== SEC[k]).map((x) => [x, SECNAMES[x]]), req: 1, full: 1 });
  fields.push({ k: 'note', l: needNote ? 'Reason (required)' : mode === 'submit' ? 'What was done, and what should the manager check? (optional)' : 'Note (optional)', t: 'textarea', req: needNote, ph: mode === 'return' ? 'What needs to be corrected?' : '' });
  const F = buildForm(fields, {}, { isNew: true });
  const go_ = btn(T.split(' ')[0] === 'Submit' ? 'Submit' : mode === 'ho_accept' ? 'Accept' : mode === 'ho_reject' ? 'Reject' : mode === 'return' ? 'Return' : mode === 'handover' ? 'Hand over' : 'Approve', act(async () => {
    const v = F.collect();
    if (!v) return;
    await api('verify', { modul: k, ref_id: rec.id, action: mode === 'approve_ho' ? 'approve' : mode, to: v.to, note: v.note });
    toast(T + ' — done');
    m.close();
    loadRefs().catch(() => {});
    if (after) after();
  }), needNote ? 'danger' : 'pri');
  const m = modal(T + ' — ' + (rec.nama || rec.nama_project || rec.judul), F.el, { foot: [btn('Cancel', () => m.close()), go_] });
}

function verifBar(k, rec, after) {
  const mgr = isMgrOf(k), vs = rec.verif_status || '', W = B.perms[k].write, acts = h('div', { class: 'acts' });
  const destMgr = rec.ho_to && (B.user.role === 'ADMIN' || B.user.role === rec.ho_to + '_MGR');
  if (W && !mgr && ['', 'Working', 'Returned'].includes(vs) && canWorkOn(k, rec)) acts.append(btn('✔ Submit for verification', () => verifDialog(k, rec, 'submit', after), 'pri'));
  if (mgr && vs === 'Submitted') acts.append(btn('Return to PIC…', () => verifDialog(k, rec, 'return', after), 'danger'), btn('Approve', () => verifDialog(k, rec, 'approve', after), 'pri'), btn('Approve & hand over…', () => verifDialog(k, rec, 'approve_ho', after)));
  else if (mgr && ['', 'Approved'].includes(vs) && (!rec.ho_status || rec.ho_status === 'Rejected')) acts.append(btn('Hand over to another section…', () => verifDialog(k, rec, 'handover', after)));
  if (destMgr && rec.ho_status === 'Pending') acts.append(btn('Reject handover…', () => verifDialog(k, rec, 'ho_reject', after), 'danger'), btn('Accept handover', () => verifDialog(k, rec, 'ho_accept', after), 'pri'));
  return h('div', { class: 'card inner', style: 'margin:10px 0;display:flex;gap:12px;align-items:center;flex-wrap:wrap;justify-content:space-between' },
    h('div', { style: 'flex:1;min-width:220px' }, h('b', {}, 'Verification: '), vs ? badge(vs) : h('span', { class: 'badge mut' }, 'Not in the verification flow'),
      rec.verif_note ? h('div', { class: 'sm mut' }, (rec.verif_by ? rec.verif_by + ': ' : '') + rec.verif_note) : null,
      rec.ho_to ? h('div', { class: 'sm', style: 'margin-top:4px' }, 'Handover to ' + SECNAMES[rec.ho_to] + ': ', badge(rec.ho_status), rec.ho_note ? ' — ' + rec.ho_note : '') : null), acts);
}

async function verifPanel(k, rec, box) {
  const L = await api('verifList', { modul: k, ref_id: rec.id });
  box.innerHTML = '';
  box.append(L.length ? h('ul', { class: 'tl' }, L.map((x) => h('li', {},
    h('div', {}, h('b', {}, fmtD(x.ts.slice(0, 10))), ' ', h('span', { class: 'badge pri' }, x.aksi), ' ', h('span', { class: 'mut sm' }, x.dari + (x.ke_bagian ? ' → ' + SECNAMES[x.ke_bagian] : ''))), x.catatan ? h('div', {}, x.catatan) : null)))
    : h('div', { class: 'empty' }, 'No verification activity yet. The PIC submits finished work here, and the manager approves or returns it.'));
}

const PURGE_LBL = { PPC: 'PPC request', ENG: 'Engineering tender documents', PROC: 'Procurement tenders', PRJ: 'Projects', OPS: 'Work orders', INSP: 'Field inspections', OFFERS: 'Vendor bids', EVALS: 'Vendor reviews', PAY: 'Payment terms', progress: 'Progress updates', docs: 'Uploaded documents and photos' };
async function purgeDialog(k, rec, after) {
  const pv = await api('purgePreview', { modul: k, id: rec.id }).catch((e) => { toast(e.message, 1); return null; });
  if (!pv) return;
  const inp = h('input', { placeholder: 'Type DELETE to confirm', autocomplete: 'off', 'aria-label': 'Type DELETE to confirm' });
  const go_ = h('button', {
    class: 'btn danger',
    disabled: true,
    onclick: act(async () => {
      go_.disabled = true;
      await api('purge', { modul: k, id: rec.id });
      toast('Deleted with all related data');
      m.close();
      patchLC(k, null, rec.id);
      if (after) after();
      loadRefs().catch(() => {});
    }),
  }, 'Delete permanently');
  inp.oninput = () => { go_.disabled = inp.value.trim() !== 'DELETE'; };
  const body = h('div', {}, h('p', {}, h('b', {}, pv.nama), ' and everything linked to it will be deleted permanently. This cannot be undone.'),
    h('ul', { style: 'margin:10px 0 14px;padding-left:20px' }, Object.keys(pv.counts).map((n) => h('li', {}, `${pv.counts[n]} × ${PURGE_LBL[n] || n}`))), inp);
  const m = modal('Delete with all related data', body, { foot: [btn('Cancel', () => m.close()), go_] });
}

function openAssign(k, rec, after) {
  const F = buildForm([
    { k: 'pic', l: 'Assign to (PIC)', t: 'select', src: 'users:' + SEC[k], req: 1, full: 1 },
    { k: 'due', l: 'Please finish by (optional)', t: 'date' },
    { k: 'instruksi', l: 'Instructions for the PIC', t: 'textarea', ph: 'What should be done, priorities, expected output…' }], { pic: rec[PICF[k]] || '' }, { isNew: true });
  const go_ = btn('Assign', act(async () => {
    const v = F.collect();
    if (!v) return;
    await api('assign', Object.assign({ modul: k, ref_id: rec.id }, v));
    toast('Work assigned to ' + v.pic);
    m.close();
    loadRefs().catch(() => {});
    if (after) after();
  }), 'pri');
  const m = modal('Assign work — ' + (rec.nama_project || rec.judul), F.el, { foot: [btn('Cancel', () => m.close()), go_] });
}

async function dispoPanel(k, rec, box) {
  const L = await api('dispoList', { modul: k, ref_id: rec.id });
  box.innerHTML = '';
  box.append(h('div', { class: 'sm mut', style: 'margin-bottom:8px' }, 'Current PIC: ' + (rec[PICF[k]] || 'not assigned yet')));
  box.append(L.length ? h('ul', { class: 'tl' }, L.map((x) => h('li', {},
    h('div', {}, h('b', {}, fmtD(x.ts.slice(0, 10))), ' ', h('span', { class: 'badge pri' }, x.dari + ' → ' + x.kepada), x.due ? h('span', { class: 'badge mut', style: 'margin-left:6px' }, 'by ' + fmtD(x.due)) : null),
    x.instruksi ? h('div', {}, x.instruksi) : null)))
    : h('div', { class: 'empty' }, 'No assignments yet. A manager can assign this item to a PIC with the “Assign” button.'));
}

/* =============== PROGRESS, DOKUMEN, PENAWARAN, INSPEKSI, PEMBAYARAN, EVALUASI =============== */
const STAGEKEY = { eng: 'Tahapan Engineering', proc: 'Tahapan Procurement', prj: 'Tahapan Project', ops: 'Tahapan Operations' };
function stagePcts(k) {
  const L = B.refs.master[STAGEKEY[k]] || [], w = L.map((x) => Number(x.bobot) || 0), tot = w.reduce((a, b) => a + b, 0);
  if (L.length && tot > 0 && w.every((x) => x > 0)) { let c = 0; return w.map((x) => { c += x; return Math.round((c / tot) * 100); }); }
  return L.map((_, i) => Math.round(((i + 1) / L.length) * 100));
}

async function progPanel(k, rec, W, box, reload) {
  const list = await api('progressList', { modul: k, ref_id: rec.id });
  const st = (B.refs.master[STAGEKEY[k]] || []).map((x) => x.nilai), P = stagePcts(k), pct = (i) => P[i];
  const idx = list.map((x) => st.indexOf(x.tahapan)).filter((i) => i >= 0), last = idx.length ? Math.max(...idx) : -1;
  box.innerHTML = '';
  box.append(bar(rec.progress));
  if (st.length) box.append(h('div', { class: 'chips' }, st.map((n, i) => h('span', { class: 'chip' + (i <= last ? ' done' : i === last + 1 ? ' next' : '') }, (i <= last ? '✓ ' : '') + n + ' · ' + pct(i) + '%'))));
  if (W) {
    const nxt = Math.min(last + 1, st.length - 1);
    const f = buildForm([
      { k: 'tanggal', l: 'Update Date', t: 'date', req: 1 },
      st.length ? { k: 'tahapan', l: 'Work Stage (fills in the percentage automatically)', t: 'select', opts: st } : null,
      { k: 'persen', l: 'Total Progress (%)', t: 'number', req: 1 },
      { k: 'deskripsi', l: 'Update Description', t: 'textarea', req: 1 }, { k: 'catatan', l: 'Notes', t: 'textarea' }].filter(Boolean),
      { tanggal: today(), tahapan: st.length ? st[nxt] : '', persen: st.length ? String(pct(nxt)) : (rec.progress || '0') },
      { onChange: (key, V, set) => { if (key === 'tahapan') { const i = st.indexOf(V.tahapan); if (i >= 0) set('persen', String(pct(i))); } } });
    box.append(h('div', { class: 'card inner' }, f.el, h('div', { style: 'margin-top:12px' }, btn('Save update', act(async () => { const v = f.collect(); if (!v) return; await api('progressAdd', Object.assign({ modul: k, ref_id: rec.id }, v)); toast('Update saved'); reload(); }), 'pri'))));
  }
  box.append(list.length ? h('ul', { class: 'tl' }, list.map((x) => h('li', {},
    h('div', {}, h('b', {}, fmtD(x.tanggal)), ' ', h('span', { class: 'badge pri' }, x.persen + '%'), ' ', x.tahapan ? h('span', { class: 'badge mut' }, x.tahapan) : null, ' ', h('span', { class: 'mut sm' }, x.by)),
    h('div', {}, x.deskripsi), x.catatan ? h('div', { class: 'mut sm' }, 'Notes: ' + x.catatan) : null,
    W ? h('button', { class: 'btn sm', onclick: act(async () => { if (!await ask('Delete this update?')) return; await api('progressDelete', { id: x.id }); reload(); }) }, 'Delete') : null)))
    : h('div', { class: 'empty' }, 'No progress updates yet.'));
}

async function prepFile(f) {
  if (/^image\//.test(f.type) && !/gif|svg/.test(f.type) && f.size > 700 * 1024) {
    try {
      const img = await createImageBitmap(f), sc = Math.min(1, 1600 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * sc);
      c.height = Math.round(img.height * sc);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.82));
      if (blob && blob.size < f.size) return { blob, mime: 'image/jpeg', name: f.name.replace(/\.[^.]+$/, '') + '.jpg' };
    } catch (_) {}
  }
  return { blob: f, mime: f.type || 'application/octet-stream', name: f.name };
}

async function previewImg(d) {
  toast('Loading photo…');
  const blob = await fetchDocBlob(d.id);
  const url = URL.createObjectURL(blob);
  modal(d.nama_file, h('img', { src: url, alt: d.nama_file, style: 'max-width:100%;height:auto;border-radius:10px;display:block;margin:0 auto' }), { wide: true });
}

async function dl(d) {
  toast('Preparing download…');
  const blob = await fetchDocBlob(d.id);
  const a = h('a', { href: URL.createObjectURL(blob), download: d.nama_file });
  document.body.append(a);
  a.click();
  a.remove();
}

async function docsPanel(k, id, W, box) {
  box.innerHTML = '';
  const L = await api('docsList', { modul: k, ref_id: id }), own = L.filter((d) => d.own), up = L.filter((d) => !d.own);
  const reload = () => docsPanel(k, id, W, box).catch((e) => toast(e.message, 1));
  const list = (items, del) => items.length ? h('div', {}, items.map((d) => h('div', { class: 'dl' },
    h('div', {}, h('b', {}, d.nama_file), h('div', { class: 'mut sm' }, `${d.kategori} · ${fmtSize(+d.size)} · ${d.by} · ${d.ts.slice(0, 10)}`)),
    /^image\//.test(d.mime) ? btn('Preview', act(() => previewImg(d)), 'sm') : null,
    btn('Download', act(() => dl(d)), 'sm'),
    del ? btn('Delete', act(async () => { if (!await ask('Delete this document?')) return; await api('docDelete', { id: d.id }); toast('Document deleted'); reload(); }), 'sm') : null))) : h('div', { class: 'empty' }, 'No documents yet.');
  if (W) {
    const cat = h('select', {}, docCats(k).map((c) => h('option', { value: c }, c))), fi = h('input', { type: 'file', multiple: true });
    const cam = ['ops', 'insp'].includes(k) ? h('input', { type: 'file', accept: 'image/*', capture: 'environment', multiple: true, 'aria-label': 'Take photo' }) : null;
    const go_ = h('button', {
      class: 'btn pri',
      onclick: async () => {
        const fs = [...fi.files, ...(cam ? cam.files : [])];
        if (!fs.length) return toast('Please choose a file first', 1);
        go_.disabled = true;
        try {
          for (const f of fs) {
            if (f.size > 25 * 1048576) throw new Error(f.name + ' is too large');
            toast('Uploading ' + f.name + '…');
            const pf = await prepFile(f);
            if (pf.blob.size > 10 * 1048576) throw new Error(f.name + ' is larger than 10 MB');
            await api('docUpload', { modul: k, ref_id: id, kategori: cat.value, file: pf.blob, name: pf.name });
          }
          toast('Document uploaded');
          reload();
        } catch (e) { toast(e.message, 1); go_.disabled = false; }
      },
    }, 'Upload');
    box.append(h('div', { class: 'card inner up' }, cat, cam ? h('div', {}, h('div', { class: 'lb' }, 'Files'), fi, h('div', { class: 'lb', style: 'margin-top:8px' }, '📷 Take a photo (phone camera)'), cam) : fi, go_));
  }
  box.append(list(own, W));
  if (up.length) box.append(h('h4', { style: 'margin:18px 0 4px' }, 'Documents from earlier stages'), h('div', { class: 'mut sm' }, 'Download only, for reference.'), list(up, false));
}

async function offersPanel(rec, W, box) {
  box.innerHTML = '';
  const offers = await api('list', { ent: 'offers', filter: { proc_id: rec.id } });
  const reload = () => offersPanel(rec, W, box).catch((e) => toast(e.message, 1));
  const ctx = { invited: rec.vendor_diundang };
  if (W) box.append(h('div', { style: 'margin-bottom:10px' }, btn('＋ Record vendor bid', () => openForm('offers', null, { proc_id: rec.id }, reload, ctx), 'pri')));
  if (!offers.length) return box.append(h('div', { class: 'empty' }, 'No bids yet. Invited vendors: ' + ((rec.vendor_diundang || '').split(',').filter(Boolean).map(vname).join(', ') || '–')));
  const sorted = offers.filter((o) => Number(o.nilai) > 0).sort((a, b) => a.nilai - b.nilai), low = sorted.length ? Number(sorted[0].nilai) : 0;
  box.append(h('h4', { style: 'margin:6px 0 8px' }, 'Vendor comparison'),
    h('div', { class: 'tw' }, h('table', { class: 'tbl' },
      h('thead', {}, h('tr', {}, ['Vendor', 'Bid', 'Gap vs lowest', 'Performance score', 'Status'].map((t) => h('th', {}, t)))),
      h('tbody', {}, (sorted.length ? sorted : offers).map((o) => {
        const v = B.refs.vendors.find((x) => x.id === o.vendor) || {};
        return h('tr', { style: 'cursor:default' },
          h('td', { 'data-label': 'Vendor' }, vname(o.vendor)), h('td', { 'data-label': 'Bid' }, fmtRp(o.nilai)),
          h('td', { 'data-label': 'Gap' }, low && Number(o.nilai) > 0 ? (Number(o.nilai) === low ? 'Lowest' : '+' + (((Number(o.nilai) - low) / low) * 100).toFixed(1) + '%') : '–'),
          h('td', { 'data-label': 'Performance score' }, scoreBadge(v.total)), h('td', { 'data-label': 'Status' }, badge(rec.pemenang === o.vendor ? 'Pemenang' : o.status)));
      })))));
  box.append(h('h4', { style: 'margin:18px 0 4px' }, 'Details per vendor'));
  offers.forEach((o) => box.append(h('div', { class: 'card inner' },
    h('div', { class: 'dh' }, h('div', {}, h('b', {}, vname(o.vendor)), ' ', badge(rec.pemenang === o.vendor ? 'Pemenang' : o.status)),
      h('div', { class: 'acts' }, btn('Documents', () => { const b2 = h('div'); modal('Documents — ' + vname(o.vendor), b2, { wide: true }); docsPanel('offers', o.id, W, b2); }, 'sm'),
        W ? btn('Edit', () => openForm('offers', o, { proc_id: rec.id }, reload, ctx), 'sm') : null)),
    h('div', { class: 'sm' }, `Bid ${fmtD(o.tgl_penawaran)} · Clarification ${fmtD(o.tgl_klarifikasi)} · ${fmtRp(o.nilai)}`),
    o.catatan ? h('div', { class: 'mut sm' }, o.catatan) : null)));
}

async function inspPanel(rec, box) {
  box.innerHTML = '';
  const L = await api('list', { ent: 'insp', filter: { ops_id: rec.id } }), W = B.perms.insp.write;
  const reload = () => inspPanel(rec, box).catch((e) => toast(e.message, 1));
  if (W) box.append(h('div', { style: 'margin-bottom:10px' }, btn('＋ New inspection', () => openForm('insp', null, { ops_id: rec.id, lokasi: rec.lokasi || '', tanggal: today() }, reload), 'pri')));
  box.append(L.length ? h('div', {}, L.slice().reverse().map((x) => h('div', { class: 'li', onclick: () => openDetail('insp', x) },
    h('div', {}, h('b', {}, fmtD(x.tanggal) + ' · ' + x.lokasi), h('div', { class: 'mut sm' }, x.inspector + (x.temuan ? ' · ' + x.temuan.slice(0, 80) : ''))),
    h('div', { class: 'acts' }, badge(x.hasil), x.tl_status ? badge(x.tl_status) : null))))
    : h('div', { class: 'empty' }, 'No inspections recorded for this work order yet.'));
}

async function payPanel(procId, box) {
  box.innerHTML = '';
  const W = B.perms.pay.write;
  const d = await api('payList', { proc_id: procId });
  const reload = () => payPanel(procId, box).catch((e) => toast(e.message, 1));
  if (!d.pemenang) return box.append(h('div', { class: 'empty' }, 'Payments become available once a winning vendor and PO value are set in Procurement.'));
  const po = Number(d.nilai_po) || 0, sum = (l) => l.reduce((t, x) => t + Number(x.nilai || 0), 0);
  const paid = sum(d.rows.filter((x) => x.status === 'Dibayar')), asked = sum(d.rows.filter((x) => x.status === 'Diajukan'));
  const tot = d.rows.reduce((t, x) => t + Number(x.persen), 0), maxTr = Math.max(0, ...d.rows.map((x) => Number(x.trigger)));
  const isRet = (x) => x.jenis === 'Retention' || x.jenis === 'Retensi';
  const kp = (l, v, sub) => h('div', { class: 'card inner', style: 'margin:0' }, h('div', { class: 'mut sm' }, l), h('b', { style: 'font:600 20px var(--fc)' }, v), sub ? h('div', { class: 'mut sm' }, sub) : null);
  box.append(h('div', { class: 'mut sm', style: 'margin-bottom:8px' }, `Vendor ${vname(d.pemenang)} · PO ${d.no_po || '–'}`),
    h('div', { class: 'grid g4' }, kp('PO Value', fmtRp(po)), kp('Paid so far', fmtRp(paid), po ? ((paid / po) * 100).toFixed(0) + '% of PO' : ''), kp('Requested', fmtRp(asked)), kp('Remaining balance', fmtRp(po - paid), ((ret) => ret ? 'incl. retention ' + fmtRp(ret) : '')(sum(d.rows.filter((x) => isRet(x) && x.status !== 'Dibayar'))))),
    h('div', { style: 'margin:14px 0 6px' }, h('div', { class: 'lb' }, 'Current project progress (decides which terms can be requested)'), bar(d.progress),
      d.rows.some(isRet) ? h('div', { class: 'mut sm', style: 'margin-top:6px' }, 'Retention is released once progress reaches 100%' + (d.garansi_akhir ? ' and the warranty ends on ' + fmtD(d.garansi_akhir) + '.' : '. Enter the handover date and warranty period in Project to get a release date automatically.')) : null));
  if (d.rows.length && Math.round(tot * 100) !== 10000) box.append(h('div', { class: 'badge warn', style: 'margin:6px 0;white-space:normal' }, `Terms add up to ${tot}% — ideally 100% of the PO value.`));
  if (d.rows.length && maxTr < 100) box.append(h('div', { class: 'badge warn', style: 'margin:6px 0;white-space:normal' }, 'The last term is not tied to 100% progress yet.'));
  if (W) box.append(h('div', { class: 'acts', style: 'margin:12px 0' }, btn('＋ Add term', () => openForm('pay', null, { proc_id: procId }, reload), 'pri'),
    btn('＋ Add retention', () => openForm('pay', null, { proc_id: procId, jenis: 'Retention', termin: 'Retention / Warranty', persen: B.refs.settings.retensi_persen || '5', trigger: '100' }, reload)),
    d.rows.length ? null : btn(`Create standard schedule (20% down payment, 30% and 60% progress, final payment, ${B.refs.settings.retensi_persen || 5}% retention)`, act(async () => { await api('payDefault', { proc_id: procId }); toast('Schedule created. Adjust the percentages as needed.'); reload(); }))));
  if (!d.rows.length) return box.append(h('div', { class: 'empty' }, 'No payment schedule yet.'));
  const quick = (row, patch) => act(async () => { await api('save', { ent: 'pay', data: Object.assign({ id: row.id }, patch) }); toast('Status updated'); reload(); });
  box.append(h('div', { class: 'tw' }, h('table', { class: 'tbl' },
    h('thead', {}, h('tr', {}, ['Term', '% PO', 'Required progress', 'Value', 'Status', 'Action'].map((t) => h('th', {}, t)))),
    h('tbody', {}, d.rows.map((r) => {
      const siap = r.siap;
      const st = r.status === 'Belum Dibayar' ? h('span', { class: 'badge ' + (siap ? 'warn' : 'mut') }, siap ? 'Ready to request' : r.alasan)
        : h('span', {}, badge(r.status), r.status === 'Dibayar' ? h('div', { class: 'mut sm' }, fmtD(r.tgl_bayar)) : h('div', { class: 'mut sm' }, fmtD(r.tgl_ajuan)));
      const act_ = h('div', { class: 'acts' },
        W && r.status === 'Belum Dibayar' && siap ? btn('Request', quick(r, { status: 'Diajukan', tgl_ajuan: today() }), 'sm') : null,
        W && r.status === 'Diajukan' ? btn('Mark as paid', () => openForm('pay', Object.assign({}, r, { status: 'Dibayar', tgl_bayar: today() }), null, reload), 'sm') : null,
        W ? btn('Documents', () => { const b2 = h('div'); modal('Documents — ' + r.termin, b2, { wide: true }); docsPanel('pay', r.id, true, b2); }, 'sm') : null,
        W ? btn('Edit', () => openForm('pay', r, null, reload), 'sm') : null);
      return h('tr', { style: 'cursor:default' },
        h('td', { 'data-label': 'Term' }, h('b', {}, r.termin), isRet(r) ? h('span', { class: 'badge pri', style: 'margin-left:6px' }, 'Retention') : null), h('td', { 'data-label': '% PO' }, r.persen + '%'),
        h('td', { 'data-label': 'Required progress' }, '≥ ' + r.trigger + '%' + (isRet(r) ? ' + warranty ended' : '')), h('td', { 'data-label': 'Value' }, fmtRp(r.nilai)),
        h('td', { 'data-label': 'Status' }, st), h('td', { 'data-label': 'Action' }, act_));
    })))));
}

async function evalsPanel(rec, box) {
  box.innerHTML = '';
  const L = await api('list', { ent: 'evals', filter: { prj_id: rec.id } }), W = B.perms.evals.write;
  const reload = () => evalsPanel(rec, box).catch((e) => toast(e.message, 1));
  if (W) box.append(h('div', { style: 'margin-bottom:10px' }, btn('＋ Rate vendor performance', () => openForm('evals', null, { prj_id: rec.id, tanggal: today() }, reload), 'pri')));
  box.append(L.length ? h('div', {}, L.map((e) => h('div', { class: 'li', onclick: () => W && openForm('evals', e, null, reload) },
    h('div', {}, h('b', {}, fmtD(e.tanggal)), h('div', { class: 'mut sm' }, `${vname(e.vendor)} · by ${e.created_by}`)),
    h('div', { class: 'acts' }, scoreBadge(e.skor_teknis), scoreBadge(e.skor_nonteknis), scoreBadge(e.skor_total))))) : h('div', { class: 'empty' }, 'No reviews for this project yet.'));
}

/* =============== DASHBOARD & SEARCH =============== */
function renderDash(p, d) {
  const C = d.counts, titles = { ppc: 'PPC Requests', eng: 'Engineering', proc: 'Procurement', prj: 'Project', ops: 'Operations' };
  p.append(head('Dashboard', 'Where every project stands, from first request to handover.', btn('↻ Refresh', () => go('dash'))));
  p.append(h('div', { class: 'grid g5' }, ['ppc', 'eng', 'proc', 'prj', 'ops'].map((k) => h('div', { class: 'card kpi', tabindex: 0, onclick: () => B.perms[k].read && go(k) },
    h('div', { class: 'mut sm' }, titles[k]), h('div', { class: 'n' }, C[k].aktif), h('div', { class: 'sm mut' }, `active of ${C[k].total} · ${C[k].done} completed`),
    k !== 'ppc' ? h('div', { style: 'margin-top:8px' }, bar(C[k].avg)) : null))));
  const mx = Math.max(1, ...Object.values(C).map((x) => x.total));
  const pipe = h('div', { class: 'card' }, h('h3', {}, 'Project flow'), ['ppc', 'eng', 'proc', 'prj', 'ops'].map((k) => h('div', { class: 'hbar' }, h('span', {}, titles[k]), h('div', { class: 'bar' }, h('i', { style: `width:${(C[k].total / mx) * 100}%` })), h('b', {}, C[k].total))));
  const item = (x) => h('div', { class: 'li', onclick: act(() => openById(x.modul, x.id)) }, h('div', {}, h('b', {}, x.nama), h('div', { class: 'mut sm' }, `${titles[x.modul]} · ${x.pic || '–'} · due ${fmtD(x.target)}`)),
    h('span', { class: 'badge ' + (x.days < 0 ? 'bad' : 'warn') }, x.days < 0 ? Math.abs(x.days) + ' days overdue' : x.days === 0 ? 'Today' : x.days + ' days left'));
  const vend = h('div', { class: 'card' }, h('h3', {}, 'Vendor readiness'), h('div', { style: 'margin:10px 0' }, badge('LAYAK'), ` ${d.vend.layak}  `, badge('TIDAK LAYAK'), ` ${d.vend.tidak}  `, badge('BELUM'), ` ${d.vend.belum}`),
    d.vend.top.length ? d.vend.top.map((v) => h('div', { class: 'li', style: 'cursor:default' }, v.nama, scoreBadge(v.total))) : h('div', { class: 'mut sm' }, 'No vendor reviews yet.'));

  if (d.inc && (d.inc.pending.length || d.inc.rejected.length)) {
    const mgrAll = B.user.role === 'PPC_MGR' || B.user.role === 'ADMIN', list = mgrAll ? d.inc.rejected : d.inc.pending;
    if (list.length) p.append(h('div', { class: 'card', style: 'margin-top:14px;border-color:var(--sig)' }, h('h3', {}, mgrAll ? 'Rejected requests to re-forward' : 'Requests awaiting your decision'),
      h('div', { class: 'sm mut', style: 'margin:6px 0' }, mgrAll ? 'The receiving manager rejected these. Re-forward them to the right section.' : 'Forwarded to your section. Accept, reject (with a reason) or redirect.'),
      list.map((x) => h('div', { class: 'li', onclick: () => openIncoming(x, () => go('dash')) }, h('div', {}, h('b', {}, x.nama), h('div', { class: 'mut sm' }, `${x.dinas} · forward to ${x.tujuan} · from ${x.dari}`)), badge(x.terima_status)))));
  }
  if (d.ver && (d.ver.submitted.length || d.ver.handovers.length || d.ver.rejected.length)) {
    p.append(h('div', { class: 'card', style: 'margin-top:14px;border-color:var(--sig)' }, h('h3', {}, 'Verification and handovers'),
      h('div', { class: 'sm mut', style: 'margin:6px 0' }, `${d.ver.submitted.length} waiting for your verification · ${d.ver.handovers.length} handover(s) waiting for your acceptance${d.ver.rejected.length ? ' · ' + d.ver.rejected.length + ' rejected handover(s)' : ''}`),
      d.ver.submitted.concat(d.ver.handovers).slice(0, 6).map((x) => h('div', { class: 'li', onclick: () => go('incoming') }, h('div', {}, h('b', {}, x.nama), h('div', { class: 'mut sm' }, `${MODL[x.modul]} · PIC ${x.pic || '–'} · ${x.ho_status === 'Pending' ? 'handover from ' + x.ho_by : 'submitted by ' + (x.verif_by || x.pic)}`)), badge(x.ho_status === 'Pending' ? 'Pending' : 'Submitted'))),
      h('div', { style: 'margin-top:10px' }, btn('Open Manager Inbox', () => go('incoming'), 'sm'))));
  }
  if (d.mine && d.mine.length) {
    p.append(h('div', { class: 'card', style: 'margin-top:14px' }, h('h3', {}, 'My assignments'),
      h('div', { class: 'sm mut', style: 'margin:6px 0' }, 'Work your manager has assigned to you. Open an item to update its progress.'),
      d.mine.map((x) => h('div', { class: 'li', onclick: act(() => openById(x.modul, x.id)) },
        h('div', { style: 'flex:1;min-width:0' }, h('b', {}, x.nama), h('div', { class: 'mut sm' }, `${titles[x.modul]}${x.target ? ' · due ' + fmtD(x.target) : ''}${x.dari ? ' · from ' + x.dari : ''}`),
          x.instruksi ? h('div', { class: 'sm' }, '“' + x.instruksi.slice(0, 140) + (x.instruksi.length > 140 ? '…' : '') + '”') : null, x.vnote ? h('div', { class: 'sm', style: 'color:var(--bad)' }, 'Returned by manager: ' + x.vnote) : null, bar(x.progress)), h('div', { class: 'acts' }, badge(x.status), x.verif ? badge(x.verif) : null)))));
  }
  if (d.team && d.team.length) {
    p.append(h('div', { class: 'card', style: 'margin-top:14px' }, h('h3', {}, 'Team workload'),
      h('div', { class: 'tw', style: 'margin-top:10px' }, h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, ['Section', 'PIC', 'Open items', 'Overdue', 'Avg. progress'].map((t) => h('th', {}, t)))),
        h('tbody', {}, d.team.sort((a, b) => a.modul.localeCompare(b.modul) || b.open - a.open).map((x) => h('tr', { style: 'cursor:default' },
          h('td', { 'data-label': 'Section' }, titles[x.modul]), h('td', { 'data-label': 'PIC' }, x.pic || h('span', { class: 'badge warn' }, 'Not assigned')),
          h('td', { 'data-label': 'Open items' }, x.open), h('td', { 'data-label': 'Overdue' }, x.late ? h('span', { class: 'badge bad' }, x.late) : '0'), h('td', { 'data-label': 'Avg. progress' }, bar(x.avg)))))))));
  }
  if (d.insp) {
    p.append(h('div', { class: 'card', style: 'margin-top:14px' }, h('h3', {}, 'Open inspection findings'),
      h('div', { class: 'sm', style: 'margin:8px 0' }, `Open follow-ups: ${d.insp.open} · Major findings still open: ${d.insp.major}`),
      d.insp.items.length ? d.insp.items.map((x) => h('div', { class: 'li', onclick: act(() => openById('insp', x.id)) }, h('div', {}, h('b', {}, x.ref), h('div', { class: 'mut sm' }, `${x.lokasi} · follow-up due ${fmtD(x.tl_target)}`)), h('div', { class: 'acts' }, badge(x.hasil), badge(x.tl_status))))
        : h('div', { class: 'mut sm' }, 'No open findings. Nice work.')));
  }
  if (d.pay) {
    p.append(h('div', { class: 'card', style: 'margin-top:14px' }, h('h3', {}, 'Vendor payments'),
      h('div', { class: 'sm', style: 'margin:8px 0' }, `Ready to request: ${d.pay.siap} terms (${fmtRp(d.pay.nilaiSiap)}) · Requested: ${d.pay.diajukan} (${fmtRp(d.pay.nilaiDiajukan)}) · Paid: ${fmtRp(d.pay.dibayar)}`),
      d.pay.items.length ? d.pay.items.map((x) => h('div', { class: 'li', onclick: act(() => B.perms.proc.read ? openById('proc', x.proc_id) : null) }, h('div', {}, h('b', {}, x.nama), h('div', { class: 'mut sm' }, `${x.termin} · ${fmtRp(x.nilai)}`)), x.status === 'Diajukan' ? badge('Diajukan') : h('span', { class: 'badge warn' }, 'Ready to request'))) : h('div', { class: 'mut sm' }, 'No terms are waiting.')));
  }
  p.append(h('div', { class: 'grid g2', style: 'margin-top:14px' }, pipe, vend),
    h('div', { class: 'grid g2', style: 'margin-top:14px' },
      h('div', { class: 'card' }, h('h3', {}, 'Overdue'), d.late.length ? d.late.map(item) : h('div', { class: 'mut', style: 'padding-top:10px' }, 'Nothing is past its target date.')),
      h('div', { class: 'card' }, h('h3', {}, 'Due in the next 7 days'), d.soon.length ? d.soon.map(item) : h('div', { class: 'mut', style: 'padding-top:10px' }, 'Nothing is close to its target date.'))));
}

async function pageDash(p) {
  const my = S.nav, draw = (d) => { if (S.nav !== my) return; p.innerHTML = ''; renderDash(p, d); };
  if (S.preDash) { const d0 = S.preDash; S.preDash = null; LC.dash = d0; return draw(d0); }
  const hit = LC.dash;
  if (hit) draw(hit);
  const d = await api('dashboard'), same = hit && JSON.stringify(hit) === JSON.stringify(d);
  LC.dash = d;
  if (!same) draw(d);
}

async function pageSearch(p) {
  const inp = h('input', { class: 'srch', placeholder: 'Search by project name, dinas, tender no., PO no., vendor or PIC…', 'aria-label': 'Search projects', autofocus: true });
  const out = h('div', { class: 'grid' });
  p.append(head('Project Search', 'See where a project stands in PPC, Engineering, Procurement and Project, along with its vendors.'), h('div', { class: 'tool' }, inp), out);
  let timer, seq = 0;
  async function run() {
    const me = ++seq;
    out.innerHTML = '<div class="pad mut">Searching…</div>';
    try {
      const r = await api('search', { q: inp.value });
      if (me !== seq) return;
      out.innerHTML = '';
      if (!r.length) out.append(h('div', { class: 'empty card' }, 'No matching projects.'));
      r.forEach((c) => out.append(chainCard(c)));
    } catch (e) { out.innerHTML = ''; toast(e.message, 1); }
  }
  inp.oninput = () => { clearTimeout(timer); timer = setTimeout(run, 350); };
  await run();
}

function chainCard(c) {
  const P = c.ppc, R = c.proc[c.proc.length - 1], J = c.prj[c.prj.length - 1];
  const card = h('div', { class: 'card' },
    h('div', { class: 'dh' }, h('div', {}, h('h3', {}, P.nama_project), h('div', { class: 'mut sm' }, `${P.no_dokumen} · ${P.dinas} · PIC ${P.pic_dinas || '–'}`)), h('div', { class: 'acts' }, badge(P.status), btn('▣ Report', () => openReport(P.id), 'sm'))), stepper(c));
  if (R && R.offers.length) card.append(h('div', { class: 'sm', style: 'margin-top:10px' }, h('b', {}, 'Vendor bids: '), R.offers.map((o) => `${o.vendor_nama} ${fmtRp(o.nilai)}`).join(' · ')));
  if (J && J.evals.length) card.append(h('div', { class: 'sm', style: 'margin-top:6px' }, h('b', {}, 'Vendor review: '), J.vendor_nama + ' ', scoreBadge(J.evals[J.evals.length - 1].skor_total)));
  if (c.timeline.length) {
    const tl = h('ul', { class: 'tl hide' }, c.timeline.map((x) => h('li', {}, h('b', {}, fmtD(x.tanggal)), ' ', h('span', { class: 'badge pri' }, ({ eng: 'Engineering', proc: 'Procurement', prj: 'Project', ops: 'Operations' }[x.modul] || x.modul) + ' ' + x.persen + '%'), ' ', h('span', { class: 'mut sm' }, x.by), h('div', {}, x.deskripsi))));
    const t = h('button', { class: 'btn sm', style: 'margin-top:12px', onclick: () => { tl.classList.toggle('hide'); t.textContent = tl.classList.contains('hide') ? 'Show update history' : 'Hide history'; } }, 'Show update history');
    card.append(t, tl);
  }
  return card;
}

/* =============== PERFORMA VENDOR, PENGATURAN, AKUN =============== */
async function pageVendor(p) {
  const tabs = [];
  if (B.perms.vendors.read) tabs.push(['rank', 'Ranking']);
  if (B.perms.evals.read) tabs.push(['eval', 'Review']);
  if (B.perms.vendors.read) tabs.push(['master', 'Vendor Master']);
  let cur = tabs[0][0];
  const body = h('div'), bar_ = h('div', { class: 'tabs' });
  p.append(head('Vendor Performance', `Total score = technical ${B.refs.settings.bobot_teknis}% + non-technical ${B.refs.settings.bobot_nonteknis}%. A vendor is eligible when its average is at least ${B.refs.settings.ambang_layak}%.`), bar_, body);
  async function draw() {
    bar_.innerHTML = '';
    tabs.forEach(([k, l]) => bar_.append(h('button', { class: k === cur ? 'on' : '', onclick: () => { cur = k; draw(); } }, l)));
    body.innerHTML = '';
    if (cur === 'rank') await rank(body);
    else if (cur === 'eval') await entityPage('evals', body);
    else await entityPage('vendors', body);
  }
  await draw();
}

async function rank(box) {
  const L = (await api('vendorPerf')).filter((v) => v.aktif === 'Y').sort((a, b) => (b.total ?? -1) - (a.total ?? -1));
  if (!L.length) return box.append(h('div', { class: 'empty card' }, 'No active vendors yet.'));
  box.append(h('div', { class: 'tw' }, h('table', { class: 'tbl' },
    h('thead', {}, h('tr', {}, ['Vendor', 'Category', 'Reviews', 'Technical', 'Non-technical', 'Total', 'Eligibility'].map((t) => h('th', {}, t)))),
    h('tbody', {}, L.map((v) => h('tr', { tabindex: 0, onclick: () => vendorDetail(v) },
      h('td', { 'data-label': 'Vendor' }, h('b', {}, v.nama)), h('td', { 'data-label': 'Category' }, v.kategori || '–'), h('td', { 'data-label': 'Reviews' }, v.n),
      h('td', { 'data-label': 'Technical' }, scoreBadge(v.teknis)), h('td', { 'data-label': 'Non-technical' }, scoreBadge(v.nonteknis)), h('td', { 'data-label': 'Total' }, scoreBadge(v.total)), h('td', { 'data-label': 'Eligibility' }, badge(v.status))))))));
}

async function vendorDetail(v) {
  const body = h('div');
  modal(v.nama, body, { wide: true });
  body.append(h('div', { class: 'dh' }, h('div', {}, badge(v.status), ' ', h('span', { class: 'mut' }, `${v.n} reviews · total `), scoreBadge(v.total))));
  body.append(h('h4', { style: 'margin:10px 0' }, 'Average per aspect'), h('div', { class: 'grid g2' }, [...TECH, ...NONT].map((k) => h('div', {}, h('div', { class: 'sm' }, `${LBL[k]} · ${TECH.includes(k) ? 'technical' : 'non-technical'}`), v.aspects[k] == null ? h('span', { class: 'mut sm' }, 'no scores yet') : bar(v.aspects[k])))));
  if (B.perms.evals.read) {
    try {
      const e = await api('list', { ent: 'evals', filter: { vendor: v.id } });
      body.append(h('h4', { style: 'margin:18px 0 4px' }, 'Review history'), e.length ? e.slice().reverse().map((x) => h('div', { class: 'li', style: 'cursor:default' }, h('div', {}, h('b', {}, x.nama_project), h('div', { class: 'mut sm' }, fmtD(x.tanggal) + ' · ' + x.created_by)), scoreBadge(x.skor_total))) : h('div', { class: 'mut' }, 'None yet.'));
    } catch (_) {}
  }
}

async function pageSettings(p) {
  const s = B.refs.settings, v = Object.assign({}, s);
  const sum = (l, V) => l.reduce((t, k) => t + (Number(V['w_' + k]) || 0), 0);
  const f = buildForm([
    { k: 'app_title', l: 'App Name', full: 1 },
    { k: 'kode_tender', l: 'Tender Number Code (001/CODE/Year/Rev.)' },
    { k: 'ambang_layak', l: 'Vendor Eligibility Threshold (%)', t: 'number' },
    { k: 'retensi_persen', l: 'Default Retention / Warranty (% of PO value, max 20)', t: 'number' },
    { k: 'bobot_teknis', l: 'Technical Aspects Weight (%)', t: 'number', grp: 'Split of the total score' }, { k: 'bobot_nonteknis', l: 'Non-technical Aspects Weight (%)', t: 'number' },
    { k: 'cek1', l: 'Check', t: 'auto', full: 1, fn: (V) => (+V.bobot_teknis + +V.bobot_nonteknis === 100 ? 'Technical + non-technical = 100% ✓' : `Technical + non-technical = ${+V.bobot_teknis + +V.bobot_nonteknis}% (must be 100%)`) },
    ...TECH.map((k, i) => ({ k: 'w_' + k, l: LBL[k] + ' (%)', t: 'number', grp: i === 0 ? 'Weights inside the technical aspects' : null })),
    { k: 'cek2', l: 'Check', t: 'auto', full: 1, fn: (V) => (sum(TECH, V) === 100 ? 'Technical aspects total = 100% ✓' : `Technical aspects total = ${sum(TECH, V)}% (must be 100%)`) },
    ...NONT.map((k, i) => ({ k: 'w_' + k, l: LBL[k] + ' (%)', t: 'number', grp: i === 0 ? 'Weights inside the non-technical aspects' : null })),
    { k: 'cek3', l: 'Check', t: 'auto', full: 1, fn: (V) => (sum(NONT, V) === 100 ? 'Non-technical aspects total = 100% ✓' : `Non-technical aspects total = ${sum(NONT, V)}% (must be 100%)`) }], v);
  p.append(head('Scoring Weights', 'These weights are used to calculate vendor scores and decide eligibility for future tenders.'),
    h('div', { class: 'card' }, f.el, h('div', { style: 'margin-top:16px' }, btn('Save settings', act(async () => {
      const vals = f.collect();
      if (!vals) return;
      await api('saveSettings', { values: vals });
      await loadRefs();
      toast('Settings saved');
      go('settings');
    }), 'pri'))));
}

async function pageAkun(p) {
  const f = buildForm([{ k: 'old', l: 'Current Password', t: 'pass', req: 1, full: 1 }, { k: 'neu', l: 'New Password (min. 6 characters)', t: 'pass', req: 1, full: 1 }], {});
  p.append(head('My Account'), h('div', { class: 'card' }, h('div', { style: 'margin-bottom:14px' }, h('b', {}, B.user.nama), h('div', { class: 'mut sm' }, `${B.user.username} · ${roleLabel(B.user.role)}`)), f.el,
    h('div', { style: 'margin-top:14px' }, btn('Change password', act(async () => { const v = f.collect(); if (!v) return; await api('changePassword', v); toast('Password changed'); go('akun'); }), 'pri'))));
}

/* =============== SHELL, LOGIN, ROUTER =============== */
const NAV_ICONS = {
  dash: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  incoming: '<polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  ppc: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="9" y1="13" x2="15" y2="13"/><line x1="9" y1="17" x2="13" y2="17"/>',
  eng: '<path d="M12 2v3"/><circle cx="12" cy="7.5" r="2.5"/><path d="m10 9.5-4.5 11.5"/><path d="m14 9.5 4.5 11.5"/><path d="M6 16h12"/>',
  proc: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/><path d="M2 13h20"/>',
  prj: '<path d="M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16"/><path d="M2 21h20"/><path d="M9 7h6"/><path d="M9 11h6"/><path d="M9 15h6"/>',
  ops: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
  insp: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
  vendor: '<circle cx="12" cy="8.5" r="5.5"/><path d="M8.5 13.5 7 22l5-3 5 3-1.5-8.5"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  master: '<line x1="9" y1="6" x2="20" y2="6"/><line x1="9" y1="12" x2="20" y2="12"/><line x1="9" y1="18" x2="20" y2="18"/><circle cx="4.5" cy="6" r="1.2" fill="currentColor" stroke="none"/><circle cx="4.5" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="4.5" cy="18" r="1.2" fill="currentColor" stroke="none"/>',
  holidays: '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/><path d="M8 14h.01"/><path d="M12 14h.01"/><path d="M16 14h.01"/><path d="M8 18h.01"/><path d="M12 18h.01"/>',
  settings: '<path d="M12 3v18"/><path d="M8 21h8"/><path d="M5 7h14"/><path d="m5 7-2.5 6a3 3 0 0 0 5 0L5 7Z"/><path d="m19 7-2.5 6a3 3 0 0 0 5 0L19 7Z"/>',
  akun: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="9.5" r="3"/><path d="M6.8 18.4a6 6 0 0 1 10.4 0"/>',
};

function navIcon(k) {
  const s = h('span', { class: 'nav-ic', 'aria-hidden': 'true' });
  s.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${NAV_ICONS[k] || ''}</svg>`;
  return s;
}

const PAGES = {
  dash: ['Dashboard', pageDash], search: ['Project Search', pageSearch],
  incoming: ['Manager Inbox', pageIncoming],
  ops: ['Operations', (p) => entityPage('ops', p)], insp: ['Field Inspections', (p) => entityPage('insp', p)],
  ppc: ['PPC', (p) => entityPage('ppc', p)], eng: ['Engineering', (p) => entityPage('eng', p)],
  proc: ['Procurement', (p) => entityPage('proc', p)], prj: ['Project', (p) => entityPage('prj', p)],
  vendor: ['Vendor Performance', pageVendor],
  users: ['Users', (p) => entityPage('users', p)], master: ['Dropdown Lists', async (p) => { try { if (await api('masterSeed')) await loadRefs(); } catch (_) {} await entityPage('master', p); }],
  holidays: ['Holidays', (p) => entityPage('holidays', p)], settings: ['Scoring Weights', pageSettings], akun: ['My Account', pageAkun],
};

function menuFor() {
  const P = B.perms, adm = B.user.role === 'ADMIN', m = [['', 'dash'], ['', 'search']];
  if (adm || /_MGR$/.test(B.user.role)) m.push(['', 'incoming']);
  ['ppc', 'eng', 'proc', 'prj'].forEach((k) => P[k].read && m.push([k === 'ppc' ? 'Project workflow' : '', k]));
  ['ops', 'insp'].forEach((k) => P[k].read && m.push([k === 'ops' ? 'Field work' : '', k]));
  if (P.vendors.read || P.evals.read) m.push(['', 'vendor']);
  if (adm) m.push(['Administration', 'users'], ['', 'master'], ['', 'holidays'], ['', 'settings']);
  m.push(['Account', 'akun']);
  return m;
}

function renderShell() {
  const app = $('#app');
  app.innerHTML = '';
  const side = h('aside', { class: 'side', id: 'side' },
    h('div', { class: 'brand' }, h('b'), B.refs.settings.app_title || 'Facility Management'),
    h('nav', { class: 'nav' }, menuFor().map(([g, k]) => [g ? h('div', { class: 'grp' }, g) : null, h('button', { 'data-k': k, onclick: () => { go(k); side.classList.remove('open'); scrim.classList.remove('open'); } }, navIcon(k), h('span', {}, PAGES[k][0]))])),
    h('div', { class: 'me' }, h('b', {}, B.user.nama), h('span', {}, roleLabel(B.user.role)), h('div', { style: 'margin-top:8px' }, h('button', { class: 'btn sm', onclick: () => doLogout() }, 'Sign out'))));
  const scrim = h('div', { class: 'scrim', onclick: () => { side.classList.remove('open'); scrim.classList.remove('open'); } });
  const menuBtn = h('button', { 'aria-label': 'Menu', onclick: () => { side.classList.add('open'); scrim.classList.add('open'); } });
  menuBtn.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>';
  const top = h('div', { class: 'top' }, menuBtn, h('span', { id: 'ttl' }, 'Facility Management'));
  app.append(h('div', { class: 'shell' }, side, scrim, h('div', { style: 'flex:1;min-width:0' }, top, h('main', { class: 'main', id: 'main' }))));
}

async function go(k) {
  if (!PAGES[k]) return;
  document.querySelectorAll('.nav button').forEach((b) => b.classList.toggle('on', b.dataset.k === k));
  const t = $('#ttl');
  if (t) t.textContent = PAGES[k][0];
  const main = $('#main');
  main.innerHTML = '';
  S.reload = null;
  S.nav = (S.nav || 0) + 1;
  window.scrollTo(0, 0);
  try { await PAGES[k][1](main); } catch (e) { toast(e.message, 1); }
}

function loginArt() {
  const P = 'M80 410 C150 410 160 360 230 360 S310 300 380 300 S460 230 530 230 S610 150 680 150';
  let win = '';
  for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) win += `<rect x="${-27 + c * 14}" y="${-98 + r * 16}" width="8" height="9" rx="1.5"/>`;
  const I = [
    `<rect x="-32" y="-112" width="64" height="80" rx="7" fill="#eef6f7"/><rect x="-22" y="-98" width="26" height="5" rx="2.5" fill="#8fb0b6"/><rect x="-22" y="-86" width="44" height="4" rx="2" fill="#c3d6d9"/><rect x="-22" y="-76" width="44" height="4" rx="2" fill="#c3d6d9"/><rect x="-22" y="-66" width="30" height="4" rx="2" fill="#c3d6d9"/><circle cx="14" cy="-48" r="13" fill="#14323a" stroke="#f2b705" stroke-width="3"/><path d="M8 -48l5 5 9-10" stroke="#f2b705" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
    `<rect x="-46" y="-110" width="92" height="66" rx="8" fill="#0d6d7c" stroke="#7fd0dc" stroke-width="2"/><path d="M-46 -88H46M-46 -66H46M-14 -110V-44M18 -110V-44" stroke="#7fd0dc" stroke-width="1" opacity=".35"/><path d="M-34 -52V-84h22v32M-12 -52V-70h20v18M8 -52V-94h24v42M-38 -52H40" fill="none" stroke="#fff" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/><g transform="translate(40 -40) rotate(35)"><rect x="-4" y="-34" width="8" height="46" rx="1.5" fill="#f2b705"/><path d="M-4 12L0 21L4 12z" fill="#f6d36a"/></g>`,
    `<rect x="-48" y="-108" width="96" height="76" rx="9" fill="#eef6f7"/><rect x="-34" y="-58" width="18" height="20" rx="3" fill="#8fb0b6"/><rect x="-9" y="-76" width="18" height="38" rx="3" fill="#f2b705"/><rect x="16" y="-66" width="18" height="28" rx="3" fill="#8fb0b6"/><path d="M-40 -38H40" stroke="#5f7278" stroke-width="2"/><circle cx="0" cy="-92" r="10" fill="#1f8a5b"/><path d="M-5 -92l3.5 3.5 7-8" stroke="#fff" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
    `<rect x="-52" y="-34" width="104" height="4" rx="2" fill="#5f7278"/><rect x="-36" y="-96" width="46" height="62" fill="none" stroke="#fff" stroke-width="2"/><path d="M-36 -80H10M-36 -64H10M-36 -48H10" stroke="#fff" stroke-width="2"/><rect x="-36" y="-64" width="46" height="30" fill="#35b3c4"/><rect x="-36" y="-80" width="46" height="16" fill="#35b3c4" opacity=".55"/><rect x="28" y="-114" width="6" height="80" fill="#f2b705"/><rect x="-14" y="-118" width="66" height="6" rx="2" fill="#f2b705"/><path d="M34 -118L44 -126M34 -118L24 -126" stroke="#f2b705" stroke-width="2"/><path d="M-4 -112V-92" stroke="#fff" stroke-width="1.6"/><rect x="-10" y="-92" width="12" height="8" rx="1.5" fill="#f2b705"/>`,
    `<rect x="-52" y="-34" width="104" height="4" rx="2" fill="#5f7278"/><rect x="-36" y="-108" width="48" height="74" rx="4" fill="#35b3c4"/><rect x="12" y="-80" width="28" height="46" rx="4" fill="#0d6d7c"/><g fill="#e9fbff" opacity=".9">${win}</g><path d="M-12 -108V-126" stroke="#fff" stroke-width="2"/><path d="M-12 -126h20l-6 6 6 6h-20z" fill="#f2b705"/><circle cx="34" cy="-96" r="16" fill="#1f8a5b" stroke="#14323a" stroke-width="3"/><path d="M26 -96l6 6 11-12" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
  ];
  const N = [[80, 410, 'Request', 'Incoming letter'], [230, 360, 'Engineering', 'Design, BoQ, drawings'], [380, 300, 'Procurement', 'Vendors and PO'], [530, 230, 'Execution', 'Progress and payments'], [680, 150, 'Handover', 'Warranty and retention']];
  const nodes = N.map((n, i) => `<g transform="translate(${n[0]} ${n[1]})"><g class="pop" style="animation-delay:${(0.5 + i * 0.45).toFixed(2)}s"><g class="fl" style="animation-delay:${(-i * 0.9).toFixed(1)}s">${I[i]}</g><circle r="17" fill="#14323a" stroke="#f2b705" stroke-width="3.5"/><text y="6" text-anchor="middle" fill="#fff" font-size="16" font-weight="600">${i + 1}</text><text y="46" text-anchor="middle" fill="#fff" font-size="16" font-weight="600">${n[2]}</text><text y="64" text-anchor="middle" fill="#b9cdd1" font-size="12.5">${n[3]}</text></g></g>`).join('');
  return `<svg viewBox="0 0 760 500" role="img" aria-label="Project journey illustration: request, engineering, procurement, execution, handover"><path d="${P}" fill="none" stroke="#24505a" stroke-width="12" stroke-linecap="round"/><path class="draw" pathLength="1" d="${P}" fill="none" stroke="#f2b705" stroke-width="4" stroke-linecap="round"/>${nodes}</svg>`;
}

function showLogin(msg) {
  const u = h('input', { autocomplete: 'username', required: true, 'aria-label': 'Username', autocapitalize: 'none', placeholder: 'Enter your username' });
  const pw = h('input', { type: 'password', autocomplete: 'current-password', required: true, 'aria-label': 'Password', placeholder: 'Enter your password' });
  const eye = h('button', { type: 'button', class: 'eye', 'aria-label': 'Show or hide password', onclick: () => { const on = pw.type === 'password'; pw.type = on ? 'text' : 'password'; eye.textContent = on ? 'Hide' : 'Show'; } }, 'Show');
  const b = h('button', { class: 'btn pri', style: 'justify-content:center;padding:13px;font-size:16px;border-radius:11px' }, 'Sign in');
  const form = h('form', {
    onsubmit: async (e) => {
      e.preventDefault();
      b.disabled = true;
      b.textContent = 'Signing in…';
      try {
        const r = await api('login', { username: u.value, password: pw.value });
        S.token = r.token;
        await start();
      } catch (x) { toast(x.message, 1); b.disabled = false; b.textContent = 'Sign in'; }
    },
  },
  h('div', { class: 'hello' }, h('h2', {}, 'Welcome back'), h('p', { class: 'mut' }, 'Sign in to continue to Facility Management.')),
  msg ? h('div', { class: 'badge warn', style: 'white-space:normal;border-radius:10px;padding:8px 12px' }, msg) : null,
  h('label', { class: 'f' }, h('span', { class: 'lb' }, 'Username'), u),
  h('label', { class: 'f' }, h('span', { class: 'lb' }, 'Password'), h('div', { class: 'pw' }, pw, eye)),
  b, h('div', { class: 'fine' }, 'Need access? Ask your administrator to create an account for you.'));
  $('#app').innerHTML = '';
  $('#app').append(h('div', { class: 'login' },
    h('div', { class: 'art' }, h('div', { class: 'brand', style: 'padding:0' }, h('b'), 'Facility Management'),
      (() => { const d = h('div', { class: 'ill' }); d.innerHTML = loginArt(); return d; })(),
      h('div', {}, h('h1', {}, 'Facility Management'),
        h('p', {}, 'From the first request to final handover, track approvals, tenders, progress and payments in one place, on desktop or mobile.'),
        h('div', { class: 'feat' }, h('span', {}, 'Live progress'), h('span', {}, 'Vendor scorecards'), h('span', {}, 'Staged payments'), h('span', {}, 'Warranty tracking')))),
    h('div', { class: 'form' }, form)));
}

function doLogout(why) {
  const t = S.token;
  S.token = '';
  clearTimeout(idleT);
  if (t && why !== true) logoutBeacon(t);
  B = null;
  showLogin(why === 'idle' ? 'You were signed out after 30 minutes of inactivity.' : why ? 'Your session has expired. Please sign in again.' : '');
}
window.doLogout = doLogout;

let idleT;
function armIdle() { clearTimeout(idleT); idleT = setTimeout(() => { if (B) doLogout('idle'); }, 30 * 60 * 1000); }
['click', 'keydown', 'touchstart', 'scroll'].forEach((ev) => document.addEventListener(ev, () => { if (B) armIdle(); }, { passive: true }));
window.addEventListener('pagehide', () => { if (S.token) logoutBeacon(S.token); });

async function start() {
  B = await api('bootstrap', { dash: true });
  S.preDash = B.dash;
  document.title = B.refs.settings.app_title || 'Facility Management';
  renderShell();
  go('dash');
  armIdle();
  prefetch();
}

function prefetch() {
  const ks = ['ppc', 'eng', 'proc', 'prj', 'ops', 'insp'].filter((k) => B.perms[k] && B.perms[k].read);
  let i = 0;
  const next = () => {
    if (!B || i >= ks.length) return;
    const a = { ent: ks[i++] }, key = lkey(a);
    (LC[key] ? Promise.resolve() : api('list', a).then((d) => { if (!LC[key]) LC[key] = d; })).catch(() => {}).then(() => setTimeout(next, 400));
  };
  setTimeout(next, 1200);
}

(async () => {
  if (!S.token) return showLogin();
  try { await start(); } catch (_) { showLogin(); }
})();
