'use strict';

/**
 * Mengisi data contoh realistis ke database fm_remake agar seluruh fitur
 * (Dashboard, Project Search, Manager Inbox, Engineering, Procurement, Project,
 * Operations, Field Inspections, Payments, Vendor Performance, Reports)
 * langsung dapat dicoba tanpa harus input satu per satu dari nol.
 *
 * Aman dijalankan berulang (melewati jika ppc_requests sudah terisi, kecuali --force).
 */

const { pool, withTransaction } = require('../config/db');
const { createPasswordHash } = require('../utils/crypto');

async function seedDemo(force = false) {
  await withTransaction(async (conn) => {
    const [[existing]] = await conn.query('SELECT COUNT(*) AS cnt FROM ppc_requests');
    if (existing.cnt > 0 && !force) {
      console.log('Database already contains project data. Pass --force to reset demo data.');
      return;
    }

    if (force) {
      for (const tbl of [
        'evaluations', 'payments', 'offers', 'inspections', 'projects',
        'procurements', 'eng_tenders', 'operations', 'ppc_requests',
        'documents', 'dispositions', 'verifications', 'route_logs',
        'progress_logs', 'sessions', 'number_counters', 'activity_log',
      ]) {
        await conn.query(`DELETE FROM \`${tbl}\``);
      }
      await conn.query("DELETE FROM vendors WHERE id LIKE 'vnd_demo_%'");
      await conn.query("DELETE FROM holidays WHERE id LIKE 'hol_demo_%'");
      await conn.query("DELETE FROM users WHERE id LIKE 'usr_demo_%'");
    }

    const demoUsers = [
      ['usr_demo_ppcs', 'ppc_staff', 'Rina Kartika', 'PPC'],
      ['usr_demo_ppcm', 'ppc_mgr', 'Hendra Wijaya', 'PPC_MGR'],
      ['usr_demo_engs', 'eng_staff', 'Dimas Prakoso', 'ENGINEERING'],
      ['usr_demo_engm', 'eng_mgr', 'Ir. Agung Nugroho', 'ENGINEERING_MGR'],
      ['usr_demo_prcs', 'proc_staff', 'Sari Dewi', 'PROCUREMENT'],
      ['usr_demo_prcm', 'proc_mgr', 'Bambang Susilo', 'PROCUREMENT_MGR'],
      ['usr_demo_prjs', 'prj_staff', 'Fajar Hidayat', 'PROJECT'],
      ['usr_demo_prjm', 'prj_mgr', 'Teguh Santoso', 'PROJECT_MGR'],
      ['usr_demo_opss', 'ops_staff', 'Yusuf Maulana', 'OPERATION'],
      ['usr_demo_opsm', 'ops_mgr', 'Arif Rahman', 'OPERATION_MGR'],
    ];

    for (const [id, username, nama, role] of demoUsers) {
      const creds = createPasswordHash('password123');
      await conn.query(
        `INSERT IGNORE INTO users (id, username, nama, role, salt, hash, aktif, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'Y', '2026-11-01 08:00:00')`,
        [id, username, nama, role, creds.salt, creds.hash]
      );
    }

    // Holidays
    await conn.query(
      `INSERT IGNORE INTO holidays (id, tanggal, keterangan) VALUES
       ('hol_demo_001', '2026-12-25', 'Christmas Day'),
       ('hol_demo_002', '2027-01-01', 'New Year Day')`
    );

    // Vendors
    await conn.query(
      `INSERT IGNORE INTO vendors (id, nama, kategori, kontak, telp, email, alamat, aktif) VALUES
       ('vnd_demo_001', 'PT Karya Mandiri Teknik', 'Civil', 'Bapak Slamet', '0812-3456-7890', 'slamet@karyamandiri.co.id', 'Jl. Industri Raya No. 12, Jakarta', 'Y'),
       ('vnd_demo_002', 'CV Sinar Elektro Jaya', 'Electrical', 'Ibu Ratna', '0813-9876-5432', 'ratna@sinarelektro.id', 'Jl. Gatot Subroto Km 5, Tangerang', 'Y'),
       ('vnd_demo_003', 'PT Nusantara Mekanikal', 'Mechanical', 'Bapak Rudi', '0811-2233-4455', 'rudi@nusantaramek.co.id', 'Jl. Raya Bekasi Km 18, Bekasi', 'Y'),
       ('vnd_demo_004', 'CV Prima Plumbing', 'Plumbing', 'Bapak Toni', '0815-6677-8899', 'toni@primaplumbing.id', 'Jl. Margonda No. 45, Depok', 'Y')`
    );

    // PPC 1: Completed full cycle (PPC -> ENG -> PROC -> PRJ + Payments + Evaluation)
    await conn.query(
      `INSERT INTO ppc_requests
        (id, no_dokumen, nama_project, no_surat, dinas, pic_dinas, tgl_masuk, tgl_target, deskripsi, tujuan, status, created_by, created_at, updated_at, pic_internal, terima_status, terima_oleh, terima_ts, terima_catatan)
       VALUES
        ('ppc_demo_001', '001/PPC/2026', 'Renovation of Main Substation HVAC', 'SRT/PU/2026/014', 'Dinas Pekerjaan Umum', 'Budi Santoso', '2026-11-02', '2026-12-20', 'Penggantian 4 unit chiller dan panel kontrol ruang server utama.', 'Engineering', 'Diteruskan', 'Rina Kartika', '2026-11-02 09:00:00', '2026-11-03 10:00:00', 'Rina Kartika', 'Accepted', 'Ir. Agung Nugroho', '2026-11-02 13:30:00', 'Approved for engineering survey'),
        ('ppc_demo_002', '002/PPC/2026', 'Clinic Backup Generator Overhaul', 'SRT/KES/2026/089', 'Dinas Kesehatan', 'Siti Rahma', '2026-11-18', '2026-12-15', 'Overhaul genset 250 kVA dan penggantian ATS gedung rawat jalan.', 'Engineering', 'Diteruskan', 'Rina Kartika', '2026-11-18 10:00:00', '2026-11-19 09:00:00', 'Rina Kartika', 'Accepted', 'Ir. Agung Nugroho', '2026-11-18 14:00:00', 'Urgent priority'),
        ('ppc_demo_003', '003/PPC/2026', 'School Roof Waterproofing & Drainage', 'SRT/DIK/2026/210', 'Dinas Pendidikan', 'Andi Pratama', '2026-12-01', '2026-12-12', 'Perbaikan kebocoran atap aula dan talang air sisi barat.', 'Engineering', 'Baru', 'Rina Kartika', '2026-12-01 08:45:00', '2026-12-01 08:45:00', 'Rina Kartika', 'Pending', '', NULL, ''),
        ('ppc_demo_004', '004/PPC/2026', 'Emergency Fire Hydrant Valve Replacement', 'SRT/PU/2026/099', 'Dinas Pekerjaan Umum', 'Budi Santoso', '2026-12-02', '2026-12-08', 'Penggantian valve hydrant bocor di area parkir selatan.', 'Operations', 'Diteruskan', 'Rina Kartika', '2026-12-02 09:15:00', '2026-12-02 11:00:00', 'Rina Kartika', 'Accepted', 'Arif Rahman', '2026-12-02 11:00:00', 'Dispatched to field team')`
    );

    await conn.query(
      `INSERT INTO route_logs (id, ppc_id, judul, dari, dari_role, tujuan, aksi, catatan, ts) VALUES
       ('rt_demo_001', 'ppc_demo_001', 'Renovation of Main Substation HVAC', 'Rina Kartika', 'PPC', 'Engineering', 'Forwarded', '', '2026-11-02 09:00:00'),
       ('rt_demo_002', 'ppc_demo_001', 'Renovation of Main Substation HVAC', 'Ir. Agung Nugroho', 'ENGINEERING_MGR', 'Engineering', 'Accepted', 'Approved for engineering survey', '2026-11-02 13:30:00'),
       ('rt_demo_003', 'ppc_demo_002', 'Clinic Backup Generator Overhaul', 'Rina Kartika', 'PPC', 'Engineering', 'Forwarded', '', '2026-11-18 10:00:00'),
       ('rt_demo_004', 'ppc_demo_002', 'Clinic Backup Generator Overhaul', 'Ir. Agung Nugroho', 'ENGINEERING_MGR', 'Engineering', 'Accepted', 'Urgent priority', '2026-11-18 14:00:00'),
       ('rt_demo_005', 'ppc_demo_003', 'School Roof Waterproofing & Drainage', 'Rina Kartika', 'PPC', 'Engineering', 'Forwarded', '', '2026-12-01 08:45:00'),
       ('rt_demo_006', 'ppc_demo_004', 'Emergency Fire Hydrant Valve Replacement', 'Rina Kartika', 'PPC', 'Operations', 'Forwarded', '', '2026-12-02 09:15:00'),
       ('rt_demo_007', 'ppc_demo_004', 'Emergency Fire Hydrant Valve Replacement', 'Arif Rahman', 'OPERATION_MGR', 'Operations', 'Accepted', 'Dispatched to field team', '2026-12-02 11:00:00')`
    );

    // Engineering
    await conn.query(
      `INSERT INTO eng_tenders
        (id, ppc_id, nama_project, no_tender, engineer, tgl_start, tgl_finish, hari_kerja, estimasi_harga, deskripsi, status, progress, created_by, created_at, updated_at, verif_status, verif_by, verif_ts, verif_note, ho_to, ho_status, ho_by, ho_ts, ho_note)
       VALUES
        ('eng_demo_001', 'ppc_demo_001', 'Renovation of Main Substation HVAC', '001/ENG/2026/Rev.1', 'Dimas Prakoso', '2026-11-03', '2026-11-10', 6, 480000000.00, 'BoQ dan gambar teknik HVAC ruang server selesai.', 'Selesai', 100, 'Dimas Prakoso', '2026-11-03 09:00:00', '2026-11-09 16:00:00', 'Approved', 'Ir. Agung Nugroho', '2026-11-09 16:00:00', 'Approved & ready for tender', 'PROCUREMENT', 'Accepted', 'Bambang Susilo', '2026-11-10 09:00:00', 'Received by Procurement'),
        ('eng_demo_002', 'ppc_demo_002', 'Clinic Backup Generator Overhaul', '002/ENG/2026/Rev.0', 'Dimas Prakoso', '2026-11-19', '2026-12-05', 12, 220000000.00, 'Menunggu approval manager untuk spesifikasi ATS.', 'Review', 100, 'Dimas Prakoso', '2026-11-19 10:00:00', '2026-12-02 15:00:00', 'Submitted', 'Dimas Prakoso', '2026-12-02 15:00:00', 'Progress reached 100%: submitted automatically for verification', '', '', '', NULL, '')`
    );

    // Procurement (for ppc_demo_001)
    await conn.query(
      `INSERT INTO procurements
        (id, ppc_id, eng_id, nama_project, no_tender, procurement_pic, tgl_tender, vendor_diundang, ringkasan, pemenang, nilai_po, no_po, tgl_po, tf_start, tf_finish, status, progress, created_by, created_at, updated_at, verif_status, verif_by, verif_ts, verif_note, ho_to, ho_status, ho_by, ho_ts, ho_note)
       VALUES
        ('proc_demo_001', 'ppc_demo_001', 'eng_demo_001', 'Renovation of Main Substation HVAC', '001/ENG/2026/Rev.1', 'Sari Dewi', '2026-11-11', 'vnd_demo_001,vnd_demo_002,vnd_demo_003', 'Evaluasi teknis & harga selesai; PT Nusantara Mekanikal terpilih.', 'vnd_demo_003', 450000000.00, 'PO/FM/2026/011', '2026-11-16', '2026-11-18', '2026-12-18', 'PO Terbit', 100, 'Sari Dewi', '2026-11-11 09:00:00', '2026-11-16 14:00:00', 'Approved', 'Bambang Susilo', '2026-11-16 14:00:00', 'PO issued', 'PROJECT', 'Accepted', 'Teguh Santoso', '2026-11-17 09:00:00', 'Accepted for execution')`
    );

    // Offers
    await conn.query(
      `INSERT INTO offers (id, ppc_id, proc_id, vendor, tgl_penawaran, tgl_klarifikasi, nilai, status, catatan, created_by, created_at, updated_at) VALUES
       ('off_demo_001', 'ppc_demo_001', 'proc_demo_001', 'vnd_demo_001', '2026-11-13', '2026-11-14', 475000000.00, 'Menawar', 'Penawaran lengkap', 'Sari Dewi', '2026-11-13 10:00:00', '2026-11-14 11:00:00'),
       ('off_demo_002', 'ppc_demo_001', 'proc_demo_001', 'vnd_demo_002', '2026-11-13', '2026-11-14', 462000000.00, 'Klarifikasi', 'Garansi unit 12 bulan', 'Sari Dewi', '2026-11-13 11:00:00', '2026-11-14 12:00:00'),
       ('off_demo_003', 'ppc_demo_001', 'proc_demo_001', 'vnd_demo_003', '2026-11-13', '2026-11-14', 450000000.00, 'Pemenang', 'Harga terbaik & unit ready stock', 'Sari Dewi', '2026-11-13 12:00:00', '2026-11-15 15:00:00')`
    );

    // Project Execution
    await conn.query(
      `INSERT INTO projects
        (id, ppc_id, eng_id, proc_id, nama_project, no_po, vendor, inspector, tgl_mulai, tgl_target, tgl_selesai, tgl_serah_terima, garansi_bulan, garansi_akhir, catatan, status, progress, created_by, created_at, updated_at, verif_status, verif_by, verif_ts, verif_note, ho_to, ho_status, ho_by, ho_ts, ho_note)
       VALUES
        ('prj_demo_001', 'ppc_demo_001', 'eng_demo_001', 'proc_demo_001', 'Renovation of Main Substation HVAC', 'PO/FM/2026/011', 'vnd_demo_003', 'Fajar Hidayat', '2026-11-18', '2026-12-18', NULL, NULL, 12, NULL, 'Instalasi unit chiller tahap utama berjalan sesuai jadwal.', 'Berjalan', 65, 'Fajar Hidayat', '2026-11-18 08:30:00', '2026-12-01 16:00:00', 'Working', '', NULL, '', '', '', '', NULL, '')`
    );

    // Payments
    await conn.query(
      `INSERT INTO payments
        (id, ppc_id, proc_id, nama_project, termin, persen, \`trigger\`, nilai, status, tgl_ajuan, tgl_bayar, no_ref, catatan, created_by, created_at, updated_at, jenis)
       VALUES
        ('pay_demo_001', 'ppc_demo_001', 'proc_demo_001', 'Renovation of Main Substation HVAC', 'Down Payment', 20.00, 0.00, 90000000.00, 'Dibayar', '2026-11-18', '2026-11-20', 'INV-001/2026', 'DP cair', 'Sari Dewi', '2026-11-17 10:00:00', '2026-11-20 14:00:00', 'Progress'),
        ('pay_demo_002', 'ppc_demo_001', 'proc_demo_001', 'Renovation of Main Substation HVAC', 'Term 1', 30.00, 30.00, 135000000.00, 'Diajukan', '2026-11-26', NULL, 'INV-002/2026', 'Menunggu transfer keuangan', 'Sari Dewi', '2026-11-17 10:00:00', '2026-11-26 11:00:00', 'Progress'),
        ('pay_demo_003', 'ppc_demo_001', 'proc_demo_001', 'Renovation of Main Substation HVAC', 'Term 2', 30.00, 60.00, 135000000.00, 'Belum Dibayar', NULL, NULL, '', '', 'Sari Dewi', '2026-11-17 10:00:00', '2026-11-17 10:00:00', 'Progress'),
        ('pay_demo_004', 'ppc_demo_001', 'proc_demo_001', 'Renovation of Main Substation HVAC', 'Final Payment', 15.00, 100.00, 67500000.00, 'Belum Dibayar', NULL, NULL, '', '', 'Sari Dewi', '2026-11-17 10:00:00', '2026-11-17 10:00:00', 'Progress'),
        ('pay_demo_005', 'ppc_demo_001', 'proc_demo_001', 'Renovation of Main Substation HVAC', 'Retention / Warranty', 5.00, 100.00, 22500000.00, 'Belum Dibayar', NULL, NULL, '', '', 'Sari Dewi', '2026-11-17 10:00:00', '2026-11-17 10:00:00', 'Retention')`
    );

    // Evaluation
    await conn.query(
      `INSERT INTO evaluations
        (id, ppc_id, prj_id, nama_project, vendor, tanggal, civil, mechanical, electrical, plumbing, customize, others, administrasi, biaya, safety, komunikasi, skor_teknis, skor_nonteknis, skor_total, catatan, created_by, created_at, updated_at)
       VALUES
        ('evl_demo_001', 'ppc_demo_001', 'prj_demo_001', 'Renovation of Main Substation HVAC', 'vnd_demo_003', '2026-12-01', NULL, 5, 4, NULL, NULL, NULL, 4, 5, 5, 4, 90.0, 90.0, 90.0, 'Koordinasi lapangan baik dan K3 sangat tertib.', 'Fajar Hidayat', '2026-12-01 16:30:00', '2026-12-01 16:30:00')`
    );

    // Progress Logs
    await conn.query(
      `INSERT INTO progress_logs (id, modul, ref_id, ppc_id, tanggal, persen, deskripsi, catatan, \`by\`, ts, tahapan) VALUES
       ('prg_demo_001', 'eng', 'eng_demo_001', 'ppc_demo_001', '2026-11-05', 50, 'Survey lokasi & gambar awal selesai', '', 'Dimas Prakoso', '2026-11-05 15:00:00', 'BoQ preparation'),
       ('prg_demo_002', 'eng', 'eng_demo_001', 'ppc_demo_001', '2026-11-09', 100, 'Dokumen tender difinalisasi', '', 'Dimas Prakoso', '2026-11-09 15:30:00', 'Review and finalization'),
       ('prg_demo_003', 'prj', 'prj_demo_001', 'ppc_demo_001', '2026-11-22', 25, 'Mobilisasi tim dan material chiller', '', 'Fajar Hidayat', '2026-11-22 14:00:00', 'Preparatory work'),
       ('prg_demo_004', 'prj', 'prj_demo_001', 'ppc_demo_001', '2026-12-01', 65, 'Pemasangan unit utama chiller 1-3 selesai', '', 'Fajar Hidayat', '2026-12-01 16:00:00', 'Main works')`
    );

    // Operations & Field Inspections
    await conn.query(
      `INSERT INTO operations
        (id, ppc_id, nama_project, judul, lokasi, deskripsi, pic, tim, prioritas, tgl_mulai, tgl_target, tgl_selesai, status, progress, created_by, created_at, updated_at, verif_status, verif_by, verif_ts, verif_note, ho_to, ho_status, ho_by, ho_ts, ho_note)
       VALUES
        ('ops_demo_001', 'ppc_demo_004', 'Emergency Fire Hydrant Valve Replacement', 'Replace South Parking Hydrant Valve', 'South Parking Area - Zone B', 'Penggantian gate valve 4 inch yang mengalami kebocoran.', 'Yusuf Maulana', 'Yusuf Maulana, Andi, Eko', 'High', '2026-12-02', '2026-12-08', NULL, 'In progress', 40, 'Yusuf Maulana', '2026-12-02 11:30:00', '2026-12-02 16:00:00', 'Working', '', NULL, '', '', '', '', NULL, '')`
    );

    await conn.query(
      `INSERT INTO inspections
        (id, ops_id, ppc_id, ref, tanggal, lokasi, inspector, hasil, temuan, rekomendasi, tl_target, tl_status, created_by, created_at, updated_at)
       VALUES
        ('insp_demo_001', 'ops_demo_001', 'ppc_demo_004', 'Replace South Parking Hydrant Valve', '2026-12-02', 'South Parking Area - Zone B', 'Yusuf Maulana', 'Minor findings', 'Flange gasket pada pipa cabang perlu diganti sekalian.', 'Siapkan gasket EPDM DN100 saat pemasangan valve baru.', '2026-12-06', 'Open', 'Yusuf Maulana', '2026-12-02 16:15:00', '2026-12-02 16:15:00')`
    );

    // Dispositions & Verifications
    await conn.query(
      `INSERT INTO dispositions (id, modul, ref_id, ppc_id, judul, dari, kepada, instruksi, due, ts) VALUES
       ('dsp_demo_001', 'eng', 'eng_demo_002', 'ppc_demo_002', 'Clinic Backup Generator Overhaul', 'Ir. Agung Nugroho', 'Dimas Prakoso', 'Prioritaskan dokumen teknis genset RS.', '2026-12-05', '2026-11-19 09:30:00'),
       ('dsp_demo_002', 'prj', 'prj_demo_001', 'ppc_demo_001', 'Renovation of Main Substation HVAC', 'Teguh Santoso', 'Fajar Hidayat', 'Pantau instalasi chiller dan dokumentasikan setiap tahap.', '2026-12-18', '2026-11-18 08:00:00'),
       ('dsp_demo_003', 'ops', 'ops_demo_001', 'ppc_demo_004', 'Replace South Parking Hydrant Valve', 'Arif Rahman', 'Yusuf Maulana', 'Segera isolasi jalur hydrant selatan dan ganti valve.', '2026-12-08', '2026-12-02 11:15:00')`
    );

    await conn.query(
      `INSERT INTO verifications (id, modul, ref_id, ppc_id, judul, dari, kepada, aksi, catatan, ke_bagian, ts) VALUES
       ('vrf_demo_001', 'eng', 'eng_demo_002', 'ppc_demo_002', 'Clinic Backup Generator Overhaul', 'Dimas Prakoso', 'Dimas Prakoso', 'Submitted', 'Progress reached 100%: submitted automatically for verification', '', '2026-12-02 15:00:00')`
    );

    // Counters aligned with seeded numbers
    await conn.query(
      `INSERT INTO number_counters (counter_key, last_number) VALUES
       ('cnt_PPC_2026', 4),
       ('cnt_ENG_2026', 2)
       ON DUPLICATE KEY UPDATE last_number = GREATEST(last_number, VALUES(last_number))`
    );

    console.log('Demo seed completed successfully (4 PPC, 2 ENG, 1 PROC, 1 PRJ, 5 PAY, 1 EVAL, 1 OPS, 1 INSP, 4 Vendors, 10 Demo Users).');
  });
}

const force = process.argv.includes('--force');
seedDemo(force)
  .then(() => pool.end())
  .catch((err) => {
    console.error('Demo seed failed:', err.message);
    process.exit(1);
  });
