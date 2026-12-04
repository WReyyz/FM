'use strict';

/* =============== LAPORAN PROJECT (pratinjau + cetak PDF) =============== */
function journey(d) {
  const P = d.ppc, E = d.eng[d.eng.length - 1], R = d.proc[d.proc.length - 1], J = d.prj[d.prj.length - 1];
  return [
    !!(['Diteruskan', 'Selesai'].includes(P.status) || E),
    !!(E && E.status === 'Selesai'),
    !!(R && R.status === 'PO Terbit'),
    !!(J && ['Selesai', 'Serah Terima', 'Garansi'].includes(J.status)),
    !!(J && J.tgl_serah_terima),
  ];
}

const STAGE_NAMES = ['Request', 'Engineering', 'Procurement', 'Project', 'Handover'];

function ringSvg(pct) {
  const r = 34, c = 2 * Math.PI * r, s = h('span');
  s.innerHTML = `<svg width="92" height="92" viewBox="0 0 92 92" aria-hidden="true"><circle cx="46" cy="46" r="${r}" fill="none" stroke="#e1e9e8" stroke-width="9"/><circle cx="46" cy="46" r="${r}" fill="none" stroke="#0d6d7c" stroke-width="9" stroke-linecap="round" stroke-dasharray="${((c * pct) / 100).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 46 46)"/><text x="46" y="52" text-anchor="middle" font-size="16" font-weight="600" fill="#16262b">${Math.round(pct)}%</text></svg>`;
  return s;
}

function showReport(d) {
  const ov = h('div', { class: 'rpt-ov', role: 'dialog', 'aria-label': 'Project report preview' });
  const esc = (e) => { if (e.key === 'Escape') close(); };
  function close() {
    ov.remove();
    document.body.classList.remove('has-report');
    document.removeEventListener('keydown', esc);
  }
  document.addEventListener('keydown', esc);
  ov.append(
    h('div', { class: 'rpt-bar' },
      h('div', { class: 't' }, 'Report preview'),
      h('span', { class: 'sm', style: 'opacity:.8' }, 'In the print dialog, choose “Save as PDF”.'),
      btn('🖨 Print / Save as PDF', () => {
        try { window.print(); } catch (_) { toast('Printing is blocked in this view. Open the app in a new tab and press Ctrl+P.', 1); }
      }, 'pri'),
      btn('Close', close)),
    h('div', { class: 'rpt-scroll' }, reportEl(d))
  );
  document.body.append(ov);
  document.body.classList.add('has-report');
}

const openReport = (id) => act(async () => {
  toast('Preparing report…');
  showReport(await api('report', { ppc_id: id }));
})();

function reportEl(d) {
  const P = d.ppc, E = d.eng[d.eng.length - 1], R = d.proc[d.proc.length - 1], J = d.prj[d.prj.length - 1], T = today();
  const win = R && R.pemenang, vendId = J ? J.vendor : win, vp = d.vend.find((v) => v.id === vendId);
  const po = R ? Number(R.nilai_po) || 0 : 0;
  const paid = d.pay.filter((x) => x.status === 'Dibayar').reduce((t, x) => t + Number(x.nilai || 0), 0);
  const done = journey(d), cur = done.indexOf(false), nDone = done.filter(Boolean).length;
  const ret = d.pay.find((x) => x.jenis === 'Retention' || x.jenis === 'Retensi');
  const nInv = R ? (R.vendor_diundang || '').split(',').filter(Boolean).length : 0;
  const kv = (items) => h('div', { class: 'r-kv' }, items.map(([l, v, w]) => h('div', { class: w ? 'w' : '' }, h('b', {}, l), v == null || v === '' ? '–' : v)));
  let n = 0;
  const sec = (title, badgeEl, ...kids) => h('section', { class: 'rsec' }, h('h3', {}, h('i', {}, ++n), title, badgeEl || null), kids);
  const note = (t) => h('div', { class: 'r-note' }, t);

  let nar = `${P.nama_project} was requested by ${P.dinas}${P.pic_dinas ? ' (PIC ' + P.pic_dinas + ')' : ''} on ${fmtD(P.tgl_masuk)} and is destined for ${P.tujuan}. `;
  if (!E && ['Operations', 'Operasional'].includes(P.tujuan)) {
    const opn = (d.ops || []).filter((x) => x.status !== 'Done').length;
    const ins = d.insp || [];
    const openF = ins.filter((x) => x.hasil !== 'Conforming' && x.tl_status !== 'Closed').length;
    nar += (d.ops || []).length
      ? `Operations is handling it with ${d.ops.length} work order(s) (${opn} still open) and ${ins.length} field inspection(s), ${openF} finding(s) awaiting follow-up.`
      : 'The request is waiting for Operations to create a work order.';
  } else if (!E) nar += 'The request is waiting to move on to the design stage.';
  else if (E.status !== 'Selesai') nar += `${E.engineer} is preparing the tender documents (${E.progress || 0}% done, due ${fmtD(E.tgl_finish)}).`;
  else if (!R) nar += `Tender document ${E.no_tender} is complete and waiting for Procurement to run the tender.`;
  else if (!win) nar += `The tender document is complete. The tender is running with ${nInv} invited vendors and no winner yet.`;
  else if (!J) nar += `Tender complete. ${vname(win)} was selected as the winner with a PO value of ${fmtRp(R.nilai_po)}; work has not started yet.`;
  else if (!J.tgl_serah_terima) nar += `Work by ${vname(J.vendor)} ${J.status === 'Selesai' ? 'is finished and waiting for handover' : 'is under way at ' + (J.progress || 0) + '% progress'}. Target completion is ${fmtD(J.tgl_target)}${J.tgl_target && J.status !== 'Selesai' ? ' (' + sisa(J.tgl_target).toLowerCase() + ')' : ''}.`;
  else nar += `Work by ${vname(J.vendor)} is finished and was handed over on ${fmtD(J.tgl_serah_terima)}${J.garansi_akhir ? '; the warranty runs until ' + fmtD(J.garansi_akhir) : ''}.`;

  const root = h('div', { class: 'rpt' });
  root.append(
    h('div', { class: 'r-head' },
      h('div', {}, h('div', { class: 'k' }, h('i'), 'PROJECT SUMMARY REPORT'), h('h1', {}, P.nama_project),
        h('div', { class: 'm' }, `${P.no_dokumen} · ${P.dinas}${P.pic_dinas ? ' · PIC ' + P.pic_dinas : ''}`)),
      h('div', { class: 'd' }, h('div', {}, 'Printed ' + fmtD(d.at.slice(0, 10))), h('div', {}, d.settings.app_title || 'Facility Management'))),
    h('div', { class: 'r-sum' }, ringSvg((nDone / 5) * 100), h('div', {}, h('small', {}, `Where it stands · ${nDone} of 5 stages complete`), h('p', {}, nar))),
    h('div', { class: 'r-j' }, STAGE_NAMES.map((nm, i) => {
      const sub = [fmtD(P.tgl_masuk), E ? en(E.status) : 'Not started', R ? (win ? 'PO issued' : en(R.status)) : 'Not started', J ? en(J.status) : 'Not started', J && J.tgl_serah_terima ? fmtD(J.tgl_serah_terima) : 'Pending'][i];
      return h('div', { class: 'r-s ' + (done[i] ? 'done' : i === cur ? 'cur' : '') }, h('div', { class: 'r-dot' }, done[i] ? '✓' : i + 1), h('b', {}, nm), h('span', {}, sub));
    })),
    h('div', { class: 'r-kpi' },
      h('div', {}, h('small', {}, 'PO Value'), h('strong', {}, po ? fmtRp(po) : '–'), h('small', {}, R && R.no_po ? 'No. ' + R.no_po : 'No PO yet')),
      h('div', {}, h('small', {}, 'Executing vendor'), h('strong', {}, vendId ? vname(vendId) : '–'), vp ? badge(vp.status) : h('small', {}, 'Not set yet')),
      h('div', {}, h('small', {}, 'Work progress'), h('strong', {}, J ? (J.progress || 0) + '%' : '–'), J ? bar(J.progress) : h('small', {}, 'Not started')),
      d.canPay && d.pay.length
        ? h('div', {}, h('small', {}, 'Payments'), h('strong', {}, po ? Math.round((paid / po) * 100) + '%' : '–'), h('small', {}, fmtRp(paid) + ' paid'))
        : h('div', {}, h('small', {}, 'Warranty until'), h('strong', {}, J && J.garansi_akhir ? fmtD(J.garansi_akhir) : '–'), h('small', {}, J && J.garansi_akhir ? (J.garansi_akhir < T ? 'Expired' : 'Still active') : '')))
  );

  root.append(sec('Request (PPC)', badge(P.status), kv([
    ['Requesting dinas', P.dinas], ['PIC Dinas', P.pic_dinas], ['Letter no.', P.no_surat], ['Incoming letter', fmtD(P.tgl_masuk)],
    ['Target completion', fmtD(P.tgl_target)], ['Forward to', P.tujuan], ['Attached documents', (d.docs.ppc || 0) + ' files'], ['Request description', P.deskripsi, 1],
  ])));

  root.append(sec('Engineering', E ? badge(E.status) : null, E ? [
    kv([
      ['Tender document no.', E.no_tender], ['Engineer', E.engineer], ['Cost estimate', fmtRp(E.estimasi_harga)],
      ['Schedule', fmtD(E.tgl_start) + ' → ' + fmtD(E.tgl_finish)], ['Duration', (E.hari_kerja || 0) + ' working days'],
      ['Documents (drawings, BoQ, etc.)', (d.docs.eng || 0) + ' files'], ['Document progress', bar(E.progress), 1], ['Work description', E.deskripsi, 1],
    ]),
    d.eng.length > 1 ? note(`There are ${d.eng.length} tender document versions (revisions). The latest is shown.`) : null,
  ] : note('No tender document yet.')));

  const offers = R ? R.offers.slice().sort((a, b) => (Number(a.nilai) || 1e18) - (Number(b.nilai) || 1e18)) : [];
  const low = offers.length && Number(offers[0].nilai) > 0 ? Number(offers[0].nilai) : 0;
  root.append(sec('Procurement', R ? badge(R.status) : null, R ? [
    kv([
      ['Tender document', R.no_tender], ['Procurement PIC', R.procurement_pic], ['Tender date', fmtD(R.tgl_tender)],
      ['Invited vendors', nInv + ' vendors'], ['Winner', win ? vname(win) : 'Not decided yet'], ['PO no. / value', R.no_po ? R.no_po + ' · ' + fmtRp(R.nilai_po) : '–'],
      ['Time frame', R.tf_start ? fmtD(R.tf_start) + ' → ' + fmtD(R.tf_finish) : '–'], ['PO Date', fmtD(R.tgl_po)], ['Tender document', (d.docs.proc || 0) + ' files'], ['Tender process summary', R.ringkasan, 1],
    ]),
    offers.length ? h('table', { class: 'r-tbl' },
      h('thead', {}, h('tr', {}, ['Vendor', 'Bid', 'Gap vs lowest', 'Performance score', 'Status'].map((t) => h('th', {}, t)))),
      h('tbody', {}, offers.map((o) => {
        const v = d.vend.find((x) => x.id === o.vendor) || {};
        return h('tr', { class: R.pemenang === o.vendor ? 'win' : '' },
          h('td', {}, vname(o.vendor)), h('td', {}, fmtRp(o.nilai)),
          h('td', {}, low && Number(o.nilai) > 0 ? (Number(o.nilai) === low ? 'Lowest' : '+' + (((Number(o.nilai) - low) / low) * 100).toFixed(1) + '%') : '–'),
          h('td', {}, v.total != null ? v.total + '%' : '–'), h('td', {}, R.pemenang === o.vendor ? 'Winner' : en(o.status)));
      }))) : note('No vendor bids recorded yet.'),
  ] : note('No tender process yet.')));

  root.append(sec('Project Execution', J ? badge(J.status) : null, J ? kv([
    ['No. PO', J.no_po], ['Vendor', vname(J.vendor)], ['Inspector', J.inspector], ['Started', fmtD(J.tgl_mulai)],
    ['Target completion', fmtD(J.tgl_target) + (!['Selesai', 'Serah Terima', 'Garansi'].includes(J.status) && J.tgl_target ? ' · ' + sisa(J.tgl_target) : '')],
    ['Completed', fmtD(J.tgl_selesai)], ['Work progress', bar(J.progress), 1], ['Notes', J.catatan, 1],
  ]) : note('Work has not started yet.')));

  if ((d.ops || []).length || (d.insp || []).length) {
    root.append(sec('Field Operations and Inspections', null,
      (d.ops || []).length ? h('table', { class: 'r-tbl' },
        h('thead', {}, h('tr', {}, ['Work order', 'Personnel', 'Target', 'Progress', 'Status'].map((t) => h('th', {}, t)))),
        h('tbody', {}, d.ops.map((x) => h('tr', {}, h('td', {}, x.judul + (x.lokasi ? ' · ' + x.lokasi : '')), h('td', {}, x.pic), h('td', {}, fmtD(x.tgl_target)), h('td', {}, (x.progress || 0) + '%'), h('td', {}, en(x.status)))))) : null,
      (d.insp || []).length ? h('table', { class: 'r-tbl' },
        h('thead', {}, h('tr', {}, ['Inspection', 'Inspector', 'Result', 'Follow-up'].map((t) => h('th', {}, t)))),
        h('tbody', {}, d.insp.map((x) => h('tr', {}, h('td', {}, fmtD(x.tanggal) + ' · ' + x.lokasi + (x.temuan ? ' — ' + x.temuan.slice(0, 90) : '')), h('td', {}, x.inspector), h('td', {}, x.hasil), h('td', {}, x.hasil === 'Conforming' ? '–' : (x.tl_status || '–') + (x.tl_target ? ' · due ' + fmtD(x.tl_target) : '')))))) : null));
  }

  if (d.canPay && d.pay.length) {
    root.append(sec('Vendor Payments', null,
      kv([['PO Value', fmtRp(po)], ['Paid so far', fmtRp(paid) + (po ? ' (' + Math.round((paid / po) * 100) + '%)' : '')], ['Unpaid', fmtRp(po - paid)]]),
      h('table', { class: 'r-tbl' },
        h('thead', {}, h('tr', {}, ['Term', '% PO', 'Required progress', 'Value', 'Status'].map((t) => h('th', {}, t)))),
        h('tbody', {}, d.pay.map((x) => h('tr', {},
          h('td', {}, x.termin + ((x.jenis === 'Retention' || x.jenis === 'Retensi') ? ' (retention)' : '')),
          h('td', {}, x.persen + '%'), h('td', {}, '≥ ' + x.trigger + '%'), h('td', {}, fmtRp(x.nilai)),
          h('td', {}, x.status === 'Dibayar' ? 'Paid ' + fmtD(x.tgl_bayar) : x.status === 'Diajukan' ? 'Requested ' + fmtD(x.tgl_ajuan) : 'Unpaid')))))));
  }

  const ev = d.evals, evLast = ev[ev.length - 1], th = Number(d.settings.ambang_layak);
  let evBody;
  if (!ev.length) evBody = note(J ? 'No vendor performance review for this project yet.' : 'Vendor reviews are done once work is under way.');
  else {
    const avg = (k) => { const a = ev.map((e) => Number(e[k])).filter((x) => x >= 1); return a.length ? Math.round((a.reduce((p, c) => p + c, 0) / a.length) * 20) : null; };
    const tot = Number(evLast.skor_total);
    evBody = [h('div', { class: 'r-score' }, h('div', { class: 'big' }, tot.toFixed(1) + '%'), h('div', {}, badge(tot >= th ? 'LAYAK' : 'TIDAK LAYAK'),
      h('div', { class: 'sm', style: 'color:#5f7278;margin-top:4px' }, `Technical ${evLast.skor_teknis !== '' ? evLast.skor_teknis + '%' : '–'} (weight ${d.settings.bobot_teknis}%) · Non-technical ${evLast.skor_nonteknis !== '' ? evLast.skor_nonteknis + '%' : '–'} (weight ${d.settings.bobot_nonteknis}%) · Eligibility threshold ${th}%`)))];
    if (d.canEv) evBody.push(h('div', { class: 'r-asp' }, [...TECH, ...NONT].filter((k) => avg(k) != null).map((k) => h('div', {}, h('div', { class: 'l' }, h('span', {}, `${LBL[k]} · ${TECH.includes(k) ? 'technical' : 'non-technical'}`), h('b', {}, avg(k) + '%')), bar(avg(k))))));
    if (vp) evBody.push(h('div', { class: 'sm', style: 'margin-top:10px;color:#5f7278' }, `Track record of ${vp.nama}: average ${vp.total != null ? vp.total + '%' : '–'} from ${vp.n} reviews across all projects.`));
  }
  root.append(sec('Vendor Performance Review', vendId ? h('span', { class: 'badge pri' }, vname(vendId)) : null, evBody));

  root.append(sec('Handover and Warranty', J && J.tgl_serah_terima ? badge('Serah Terima') : null, J ? kv([
    ['Work completed', fmtD(J.tgl_selesai)], ['Handover', fmtD(J.tgl_serah_terima)], ['Warranty period', J.garansi_bulan ? J.garansi_bulan + ' months' : '–'],
    ['Warranty until', J.garansi_akhir ? fmtD(J.garansi_akhir) + (J.garansi_akhir < T ? ' (expired)' : ' (active)') : '–'], ['Project documents', (d.docs.prj || 0) + ' files'],
    ['Retention', d.canPay ? (ret ? `${ret.persen}% · ${fmtRp(ret.nilai)} · ${en(ret.status)}` : '–') : 'Not shown'],
  ]) : note('Not at the handover stage yet.')));

  const MOD = { eng: 'Engineering', proc: 'Procurement', prj: 'Project', ops: 'Operations' };
  if (d.progress.length) {
    root.append(sec('Latest Updates', null, h('ul', { class: 'r-up' }, d.progress.slice(-6).reverse().map((x) => h('li', {},
      h('b', {}, fmtD(x.tanggal)), ' ', h('span', { class: 'badge pri' }, `${MOD[x.modul] || x.modul} · ${x.persen}%`), x.tahapan ? ' ' : null, x.tahapan ? h('span', { class: 'badge mut' }, x.tahapan) : null, h('div', {}, x.deskripsi))))));
  }

  const ms = [], add = (dt, label, tag) => { if (dt) ms.push({ dt, label, tag }); };
  add(P.tgl_masuk, 'Request letter received', 'Request'); add(P.tgl_target, 'Request target date', 'Request');
  d.eng.forEach((e) => { add(e.tgl_start, 'Tender document preparation started', 'Engineering'); add(e.tgl_finish, 'Tender document due', 'Engineering'); });
  d.proc.forEach((r) => { add(r.tgl_tender, 'Tender opened', 'Procurement'); add(r.tgl_po, 'PO issued ' + (r.no_po || ''), 'Procurement'); });
  d.prj.forEach((x) => { add(x.tgl_mulai, 'Work started', 'Project'); add(x.tgl_target, 'Work due', 'Project'); add(x.tgl_selesai, 'Work completed', 'Project'); add(x.tgl_serah_terima, 'Handover', 'Handover'); add(x.garansi_akhir, 'Warranty ends', 'Handover'); });
  d.pay.forEach((x) => { if (x.status === 'Dibayar') add(x.tgl_bayar, 'Payment ' + x.termin + ' paid', 'Payments'); });
  ms.sort((a, b) => a.dt.localeCompare(b.dt));
  root.append(sec('Key Milestones', null, h('ul', { class: 'r-tl' }, ms.map((m) => h('li', { class: m.dt <= T ? 'past' : '' }, h('b', {}, fmtD(m.dt)), ' ', m.label, ' ', h('em', {}, '· ' + m.tag))))));
  root.append(h('div', { class: 'r-foot' }, h('span', {}, `Prepared by ${d.by} · ${d.at}`), h('span', {}, `${d.settings.app_title || 'Facility Management'} · Internal document`)));
  return root;
}
