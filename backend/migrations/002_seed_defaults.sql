-- ============================================================================
-- 002_seed_defaults.sql
-- Data awal sistem (idempoten): user admin, settings bawaan, dan master dropdown
-- Login awal: admin / admin123 (format SHA-256 + salt kompatibel Code.gs;
-- otomatis di-upgrade ke scrypt saat login pertama kali di backend baru).
-- ============================================================================

INSERT IGNORE INTO users (id, username, nama, role, salt, hash, aktif, created_at)
VALUES (
  'usr_admin',
  'admin',
  'Administrator',
  'ADMIN',
  'seed_admin_salt_2026',
  '1dbf1d6dc8f890320a6c3a4c522379e0ee3ec7064851f8adcb571fc85c4f294c',
  'Y',
  NOW()
);

-- Settings bawaan (DEFAULTS dari Code.gs)
INSERT IGNORE INTO settings (`key`, `value`) VALUES
  ('app_title', 'Facility Management'),
  ('lang_en', '1'),
  ('kode_tender', 'ENG'),
  ('bobot_teknis', '60'),
  ('bobot_nonteknis', '40'),
  ('ambang_layak', '70'),
  ('w_civil', '20'),
  ('w_mechanical', '20'),
  ('w_electrical', '20'),
  ('w_plumbing', '15'),
  ('w_customize', '15'),
  ('w_others', '10'),
  ('w_administrasi', '25'),
  ('w_biaya', '25'),
  ('w_safety', '30'),
  ('w_komunikasi', '20'),
  ('retensi_persen', '5');

-- Master Dinas & PIC awal
INSERT IGNORE INTO master_options (id, kategori, nilai, parent, bobot) VALUES
  ('mst_dinas_001', 'Dinas', 'Dinas Pekerjaan Umum', '', NULL),
  ('mst_dinas_002', 'Dinas', 'Dinas Kesehatan', '', NULL),
  ('mst_dinas_003', 'Dinas', 'Dinas Pendidikan', '', NULL),
  ('mst_pic_00001', 'PIC', 'Budi Santoso', 'Dinas Pekerjaan Umum', NULL),
  ('mst_pic_00002', 'PIC', 'Siti Rahma', 'Dinas Kesehatan', NULL),
  ('mst_pic_00003', 'PIC', 'Andi Pratama', 'Dinas Pendidikan', NULL),

  -- Tujuan PPC
  ('mst_tuj_00001', 'Tujuan PPC', 'Engineering', '', NULL),
  ('mst_tuj_00002', 'Tujuan PPC', 'Operations', '', NULL),
  ('mst_tuj_00003', 'Tujuan PPC', 'Procurement', '', NULL),
  ('mst_tuj_00004', 'Tujuan PPC', 'Project', '', NULL),
  ('mst_tuj_00005', 'Tujuan PPC', 'Others', '', NULL),

  -- Kategori Vendor
  ('mst_ven_00001', 'Kategori Vendor', 'Civil', '', NULL),
  ('mst_ven_00002', 'Kategori Vendor', 'Mechanical', '', NULL),
  ('mst_ven_00003', 'Kategori Vendor', 'Electrical', '', NULL),
  ('mst_ven_00004', 'Kategori Vendor', 'Plumbing', '', NULL),
  ('mst_ven_00005', 'Kategori Vendor', 'Multi-discipline', '', NULL),
  ('mst_ven_00006', 'Kategori Vendor', 'Others', '', NULL),

  -- Dokumen PPC
  ('mst_dppc_0001', 'Dokumen PPC', 'Request Letter', '', NULL),
  ('mst_dppc_0002', 'Dokumen PPC', 'Requester Attachments', '', NULL),
  ('mst_dppc_0003', 'Dokumen PPC', 'Others', '', NULL),

  -- Dokumen Engineering
  ('mst_deng_0001', 'Dokumen Engineering', 'Tender Document', '', NULL),
  ('mst_deng_0002', 'Dokumen Engineering', 'Drawings', '', NULL),
  ('mst_deng_0003', 'Dokumen Engineering', 'BoQ', '', NULL),
  ('mst_deng_0004', 'Dokumen Engineering', 'Cost Estimate', '', NULL),
  ('mst_deng_0005', 'Dokumen Engineering', 'Others', '', NULL),

  -- Dokumen Procurement
  ('mst_dproc_001', 'Dokumen Procurement', 'Vendor Comparison', '', NULL),
  ('mst_dproc_002', 'Dokumen Procurement', 'Tender Summary', '', NULL),
  ('mst_dproc_003', 'Dokumen Procurement', 'PO', '', NULL),
  ('mst_dproc_004', 'Dokumen Procurement', 'Winner Documents', '', NULL),
  ('mst_dproc_005', 'Dokumen Procurement', 'Time Frame', '', NULL),
  ('mst_dproc_006', 'Dokumen Procurement', 'Others', '', NULL),

  -- Dokumen Penawaran
  ('mst_doff_0001', 'Dokumen Penawaran', 'Bid Document', '', NULL),
  ('mst_doff_0002', 'Dokumen Penawaran', 'Clarification', '', NULL),
  ('mst_doff_0003', 'Dokumen Penawaran', 'Others', '', NULL),

  -- Dokumen Project
  ('mst_dprj_0001', 'Dokumen Project', 'PO', '', NULL),
  ('mst_dprj_0002', 'Dokumen Project', 'Tender Document', '', NULL),
  ('mst_dprj_0003', 'Dokumen Project', 'Bid', '', NULL),
  ('mst_dprj_0004', 'Dokumen Project', 'BoQ', '', NULL),
  ('mst_dprj_0005', 'Dokumen Project', 'Drawings', '', NULL),
  ('mst_dprj_0006', 'Dokumen Project', 'Time Frame', '', NULL),
  ('mst_dprj_0007', 'Dokumen Project', 'Handover', '', NULL),
  ('mst_dprj_0008', 'Dokumen Project', 'Warranty', '', NULL),
  ('mst_dprj_0009', 'Dokumen Project', 'Others', '', NULL),

  -- Dokumen Pembayaran
  ('mst_dpay_0001', 'Dokumen Pembayaran', 'Invoice', '', NULL),
  ('mst_dpay_0002', 'Dokumen Pembayaran', 'Payment Proof', '', NULL),
  ('mst_dpay_0003', 'Dokumen Pembayaran', 'Progress Report', '', NULL),
  ('mst_dpay_0004', 'Dokumen Pembayaran', 'Others', '', NULL),

  -- Dokumen Operations
  ('mst_dops_0001', 'Dokumen Operations', 'Work Order', '', NULL),
  ('mst_dops_0002', 'Dokumen Operations', 'Site Photo', '', NULL),
  ('mst_dops_0003', 'Dokumen Operations', 'Report', '', NULL),
  ('mst_dops_0004', 'Dokumen Operations', 'Others', '', NULL),

  -- Dokumen Inspection
  ('mst_dinsp_001', 'Dokumen Inspection', 'Finding Photo', '', NULL),
  ('mst_dinsp_002', 'Dokumen Inspection', 'Inspection Report', '', NULL),
  ('mst_dinsp_003', 'Dokumen Inspection', 'Others', '', NULL),

  -- Tahapan Engineering (bobot total 100)
  ('mst_seng_0001', 'Tahapan Engineering', 'Data collection and survey', '', 10.00),
  ('mst_seng_0002', 'Tahapan Engineering', 'Design drawings', '', 20.00),
  ('mst_seng_0003', 'Tahapan Engineering', 'BoQ preparation', '', 20.00),
  ('mst_seng_0004', 'Tahapan Engineering', 'Cost estimate (OE/HPS)', '', 15.00),
  ('mst_seng_0005', 'Tahapan Engineering', 'Tender document drafting', '', 25.00),
  ('mst_seng_0006', 'Tahapan Engineering', 'Review and finalization', '', 10.00),

  -- Tahapan Procurement (bobot total 100)
  ('mst_sproc_001', 'Tahapan Procurement', 'Vendor shortlist', '', 10.00),
  ('mst_sproc_002', 'Tahapan Procurement', 'Tender invitation', '', 15.00),
  ('mst_sproc_003', 'Tahapan Procurement', 'Pre-bid briefing', '', 15.00),
  ('mst_sproc_004', 'Tahapan Procurement', 'Bid submission', '', 20.00),
  ('mst_sproc_005', 'Tahapan Procurement', 'Clarification and evaluation', '', 25.00),
  ('mst_sproc_006', 'Tahapan Procurement', 'Winner award and PO', '', 15.00),

  -- Tahapan Project (bobot total 100)
  ('mst_sprj_0001', 'Tahapan Project', 'Mobilization', '', 10.00),
  ('mst_sprj_0002', 'Tahapan Project', 'Preparatory work', '', 15.00),
  ('mst_sprj_0003', 'Tahapan Project', 'Main works', '', 50.00),
  ('mst_sprj_0004', 'Tahapan Project', 'Finishing', '', 10.00),
  ('mst_sprj_0005', 'Tahapan Project', 'Testing and commissioning', '', 10.00),
  ('mst_sprj_0006', 'Tahapan Project', 'Handover', '', 5.00),

  -- Tahapan Operations (bobot total 100)
  ('mst_sops_0001', 'Tahapan Operations', 'Mobilization', '', 10.00),
  ('mst_sops_0002', 'Tahapan Operations', 'Site preparation', '', 15.00),
  ('mst_sops_0003', 'Tahapan Operations', 'Execution', '', 50.00),
  ('mst_sops_0004', 'Tahapan Operations', 'Quality check', '', 15.00),
  ('mst_sops_0005', 'Tahapan Operations', 'Completion', '', 10.00);
