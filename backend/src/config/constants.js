'use strict';

/**
 * Konstanta bisnis yang dipindahkan 1:1 dari Code.gs agar seluruh aturan
 * role, alur modul, status, kategori dokumen, dan default pengaturan konsisten.
 */

const ROLES = [
  'ADMIN',
  'PPC', 'ENGINEERING', 'PROCUREMENT', 'PROJECT', 'OPERATION',
  'PPC_MGR', 'ENGINEERING_MGR', 'PROCUREMENT_MGR', 'PROJECT_MGR', 'OPERATION_MGR',
];

const PIC_FIELD = {
  ppc: 'pic_internal',
  eng: 'engineer',
  proc: 'procurement_pic',
  prj: 'inspector',
  ops: 'pic',
};

const SECTION = {
  ppc: 'PPC',
  eng: 'ENGINEERING',
  proc: 'PROCUREMENT',
  prj: 'PROJECT',
  ops: 'OPERATION',
};

const VERIF_MODS = { eng: true, proc: true, prj: true, ops: true };
const COMPLETE = {
  eng: ['Selesai'],
  proc: ['PO Terbit'],
  prj: ['Selesai', 'Serah Terima', 'Garansi'],
  ops: ['Done'],
};
const DOWN = {
  eng: 'Review',
  proc: 'Evaluasi',
  prj: 'Berjalan',
  ops: 'In progress',
};

const FORWARD_TO = ['Engineering', 'Operations', 'Procurement', 'Project', 'Others'];
const DEST_SECTION = {
  Engineering: 'ENGINEERING',
  Customize: 'ENGINEERING',
  Operations: 'OPERATION',
  Operasional: 'OPERATION',
  Procurement: 'PROCUREMENT',
  Project: 'PROJECT',
};

const TECH = ['civil', 'mechanical', 'electrical', 'plumbing', 'customize', 'others'];
const NONT = ['administrasi', 'biaya', 'safety', 'komunikasi'];

const ENT = {
  ppc: { table: 'ppc_requests', read: ['PPC'], write: ['PPC'] },
  eng: { table: 'eng_tenders', read: ['ENGINEERING'], write: ['ENGINEERING'] },
  proc: { table: 'procurements', read: ['PROCUREMENT'], write: ['PROCUREMENT'] },
  prj: { table: 'projects', read: ['PROJECT'], write: ['PROJECT'] },
  ops: { table: 'operations', read: ['OPERATION'], write: ['OPERATION'] },
  insp: { table: 'inspections', read: ['OPERATION'], write: ['OPERATION'] },
  offers: { table: 'offers', read: ['PROCUREMENT'], write: ['PROCUREMENT'] },
  pay: { table: 'payments', read: ['PROCUREMENT', 'PROJECT'], write: ['PROCUREMENT'] },
  evals: { table: 'evaluations', read: ['PROJECT', 'PROCUREMENT'], write: ['PROJECT'] },
  vendors: { table: 'vendors', read: ['PROCUREMENT', 'PROJECT', 'ENGINEERING'], write: ['PROCUREMENT'] },
  users: { table: 'users', read: [], write: [] },
  master: { table: 'master_options', read: [], write: [] },
  holidays: { table: 'holidays', read: [], write: [] },
};

const DOCREAD = {
  ppc: ['PPC', 'ENGINEERING', 'PROCUREMENT', 'PROJECT', 'OPERATION'],
  eng: ['ENGINEERING', 'PROCUREMENT', 'PROJECT'],
  proc: ['PROCUREMENT', 'PROJECT'],
  prj: ['PROJECT'],
  offers: ['PROCUREMENT'],
  pay: ['PROCUREMENT'],
  ops: ['OPERATION'],
  insp: ['OPERATION'],
};

const DOCCAT = {
  ppc: ['Request Letter', 'Requester Attachments', 'Others'],
  eng: ['Tender Document', 'Drawings', 'BoQ', 'Cost Estimate', 'Others'],
  proc: ['Vendor Comparison', 'Tender Summary', 'PO', 'Winner Documents', 'Time Frame', 'Others'],
  offers: ['Bid Document', 'Clarification', 'Others'],
  prj: ['PO', 'Tender Document', 'Bid', 'BoQ', 'Drawings', 'Time Frame', 'Handover', 'Warranty', 'Others'],
  pay: ['Invoice', 'Payment Proof', 'Progress Report', 'Others'],
  ops: ['Work Order', 'Site Photo', 'Report', 'Others'],
  insp: ['Finding Photo', 'Inspection Report', 'Others'],
};

const DOCKEY = {
  ppc: 'Dokumen PPC',
  eng: 'Dokumen Engineering',
  proc: 'Dokumen Procurement',
  offers: 'Dokumen Penawaran',
  prj: 'Dokumen Project',
  pay: 'Dokumen Pembayaran',
  ops: 'Dokumen Operations',
  insp: 'Dokumen Inspection',
};

const MASTER_DEF = {
  'Tujuan PPC': ['Engineering', 'Operations', 'Procurement', 'Project', 'Others'],
  'Kategori Vendor': ['Civil', 'Mechanical', 'Electrical', 'Plumbing', 'Multi-discipline', 'Others'],
  'Dokumen PPC': DOCCAT.ppc,
  'Dokumen Engineering': DOCCAT.eng,
  'Dokumen Procurement': DOCCAT.proc,
  'Dokumen Penawaran': DOCCAT.offers,
  'Dokumen Project': DOCCAT.prj,
  'Dokumen Pembayaran': DOCCAT.pay,
  'Dokumen Operations': DOCCAT.ops,
  'Dokumen Inspection': DOCCAT.insp,
  'Tahapan Operations': ['Mobilization', 'Site preparation', 'Execution', 'Quality check', 'Completion'],
  'Tahapan Engineering': ['Data collection and survey', 'Design drawings', 'BoQ preparation', 'Cost estimate (OE/HPS)', 'Tender document drafting', 'Review and finalization'],
  'Tahapan Procurement': ['Vendor shortlist', 'Tender invitation', 'Pre-bid briefing', 'Bid submission', 'Clarification and evaluation', 'Winner award and PO'],
  'Tahapan Project': ['Mobilization', 'Preparatory work', 'Main works', 'Finishing', 'Testing and commissioning', 'Handover'],
};

const STAGE_W = {
  'Tahapan Engineering': [10, 20, 20, 15, 25, 10],
  'Tahapan Procurement': [10, 15, 15, 20, 25, 15],
  'Tahapan Project': [10, 15, 50, 10, 10, 5],
  'Tahapan Operations': [10, 15, 50, 15, 10],
};

const STATUS = {
  ppc: ['Baru', 'Diteruskan', 'Selesai', 'Dibatalkan'],
  eng: ['Belum Mulai', 'Proses', 'Review', 'Selesai', 'Hold'],
  proc: ['Persiapan', 'Tender Berjalan', 'Evaluasi', 'PO Terbit', 'Batal'],
  prj: ['Persiapan', 'Berjalan', 'Selesai', 'Serah Terima', 'Garansi', 'Hold'],
  offers: ['Diundang', 'Menawar', 'Klarifikasi', 'Gugur', 'Pemenang'],
  pay: ['Belum Dibayar', 'Diajukan', 'Dibayar'],
  ops: ['Not started', 'In progress', 'On hold', 'Done'],
};

const DEFAULTS = {
  app_title: 'Facility Management',
  lang_en: '1',
  kode_tender: 'ENG',
  bobot_teknis: '60',
  bobot_nonteknis: '40',
  ambang_layak: '70',
  w_civil: '20',
  w_mechanical: '20',
  w_electrical: '20',
  w_plumbing: '15',
  w_customize: '15',
  w_others: '10',
  w_administrasi: '25',
  w_biaya: '25',
  w_safety: '30',
  w_komunikasi: '20',
  retensi_persen: '5',
};

const CHILD = {
  ppc: [['eng_tenders', 'ppc_id', 'ENG'], ['procurements', 'ppc_id', 'PROC'], ['projects', 'ppc_id', 'PRJ'], ['operations', 'ppc_id', 'OPS']],
  ops: [['inspections', 'ops_id', 'INSP']],
  eng: [['procurements', 'eng_id', 'PROC']],
  proc: [['projects', 'proc_id', 'PRJ'], ['offers', 'proc_id', 'OFFERS'], ['payments', 'proc_id', 'PAY']],
  prj: [['evaluations', 'prj_id', 'EVALS']],
};

const CORE_ADMIN_DELETE = ['ppc', 'eng', 'proc', 'prj', 'ops', 'insp', 'users'];

module.exports = {
  ROLES,
  PIC_FIELD,
  SECTION,
  VERIF_MODS,
  COMPLETE,
  DOWN,
  FORWARD_TO,
  DEST_SECTION,
  TECH,
  NONT,
  ENT,
  DOCREAD,
  DOCCAT,
  DOCKEY,
  MASTER_DEF,
  STAGE_W,
  STATUS,
  DEFAULTS,
  CHILD,
  CORE_ADMIN_DELETE,
};
