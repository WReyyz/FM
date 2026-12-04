-- ============================================================================
-- 001_init_schema.sql
-- Skema Database MySQL - Remake Sistem Facility Management (dari Code.gs)
-- Engine: InnoDB | Charset: utf8mb4_unicode_ci
-- ============================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- 1. Users & Sessions
CREATE TABLE IF NOT EXISTS users (
  id              CHAR(16) NOT NULL PRIMARY KEY,
  username        VARCHAR(80) NOT NULL,
  nama            VARCHAR(120) NOT NULL,
  role            ENUM(
                    'ADMIN',
                    'PPC', 'ENGINEERING', 'PROCUREMENT', 'PROJECT', 'OPERATION',
                    'PPC_MGR', 'ENGINEERING_MGR', 'PROCUREMENT_MGR', 'PROJECT_MGR', 'OPERATION_MGR'
                  ) NOT NULL,
  salt            VARCHAR(64) NOT NULL,
  hash            VARCHAR(255) NOT NULL,
  aktif           ENUM('Y', 'N') NOT NULL DEFAULT 'Y',
  failed_attempts INT UNSIGNED NOT NULL DEFAULT 0,
  locked_until    DATETIME NULL,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_users_username (username),
  KEY idx_users_role_aktif (role, aktif)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sessions (
  token       CHAR(64) NOT NULL PRIMARY KEY,
  user_id     CHAR(16) NOT NULL,
  payload     JSON NOT NULL,
  expires_at  DATETIME NOT NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_sessions_user (user_id),
  KEY idx_sessions_expires (expires_at),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Master Data, Vendors, Holidays, Settings, Number Counters
CREATE TABLE IF NOT EXISTS master_options (
  id        CHAR(16) NOT NULL PRIMARY KEY,
  kategori  VARCHAR(60) NOT NULL,
  nilai     VARCHAR(160) NOT NULL,
  parent    VARCHAR(160) NOT NULL DEFAULT '',
  bobot     DECIMAL(5,2) NULL,
  KEY idx_master_kat_parent (kategori, parent)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS vendors (
  id        CHAR(16) NOT NULL PRIMARY KEY,
  nama      VARCHAR(160) NOT NULL,
  kategori  VARCHAR(80) NOT NULL DEFAULT '',
  kontak    VARCHAR(120) NOT NULL DEFAULT '',
  telp      VARCHAR(60) NOT NULL DEFAULT '',
  email     VARCHAR(120) NOT NULL DEFAULT '',
  alamat    TEXT NULL,
  aktif     ENUM('Y', 'N') NOT NULL DEFAULT 'Y',
  UNIQUE KEY uq_vendors_nama (nama),
  KEY idx_vendors_aktif (aktif)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS holidays (
  id          CHAR(16) NOT NULL PRIMARY KEY,
  tanggal     DATE NOT NULL,
  keterangan  VARCHAR(255) NOT NULL DEFAULT '',
  UNIQUE KEY uq_holidays_tanggal (tanggal)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS settings (
  `key`   VARCHAR(64) NOT NULL PRIMARY KEY,
  `value` TEXT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS number_counters (
  counter_key  VARCHAR(40) NOT NULL PRIMARY KEY,
  last_number  INT UNSIGNED NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Core Workflow Tables (PPC -> Engineering -> Procurement -> Project)
CREATE TABLE IF NOT EXISTS ppc_requests (
  id              CHAR(16) NOT NULL PRIMARY KEY,
  no_dokumen      VARCHAR(40) NOT NULL,
  nama_project    VARCHAR(255) NOT NULL,
  no_surat        VARCHAR(120) NOT NULL DEFAULT '',
  dinas           VARCHAR(160) NOT NULL,
  pic_dinas       VARCHAR(120) NOT NULL DEFAULT '',
  tgl_masuk       DATE NOT NULL,
  tgl_target      DATE NULL,
  deskripsi       TEXT NULL,
  tujuan          VARCHAR(60) NOT NULL,
  status          VARCHAR(40) NOT NULL DEFAULT 'Baru',
  created_by      VARCHAR(120) NOT NULL,
  created_at      DATETIME NOT NULL,
  updated_at      DATETIME NOT NULL,
  pic_internal    VARCHAR(120) NOT NULL DEFAULT '',
  terima_status   VARCHAR(20) NOT NULL DEFAULT 'Pending',
  terima_oleh     VARCHAR(120) NOT NULL DEFAULT '',
  terima_ts       DATETIME NULL,
  terima_catatan  TEXT NULL,
  UNIQUE KEY uq_ppc_no_dokumen (no_dokumen),
  KEY idx_ppc_tujuan_terima (tujuan, terima_status),
  KEY idx_ppc_status (status),
  KEY idx_ppc_pic (pic_internal)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS eng_tenders (
  id              CHAR(16) NOT NULL PRIMARY KEY,
  ppc_id          CHAR(16) NOT NULL,
  nama_project    VARCHAR(255) NOT NULL,
  no_tender       VARCHAR(60) NOT NULL,
  engineer        VARCHAR(120) NOT NULL,
  tgl_start       DATE NOT NULL,
  tgl_finish      DATE NOT NULL,
  hari_kerja      INT UNSIGNED NULL,
  estimasi_harga  DECIMAL(18,2) NULL,
  deskripsi       TEXT NULL,
  status          VARCHAR(40) NOT NULL DEFAULT 'Belum Mulai',
  progress        TINYINT UNSIGNED NOT NULL DEFAULT 0,
  created_by      VARCHAR(120) NOT NULL,
  created_at      DATETIME NOT NULL,
  updated_at      DATETIME NOT NULL,
  verif_status    VARCHAR(20) NOT NULL DEFAULT 'Working',
  verif_by        VARCHAR(120) NOT NULL DEFAULT '',
  verif_ts        DATETIME NULL,
  verif_note      TEXT NULL,
  ho_to           VARCHAR(30) NOT NULL DEFAULT '',
  ho_status       VARCHAR(20) NOT NULL DEFAULT '',
  ho_by           VARCHAR(120) NOT NULL DEFAULT '',
  ho_ts           DATETIME NULL,
  ho_note         TEXT NULL,
  UNIQUE KEY uq_eng_no_tender (no_tender),
  KEY idx_eng_ppc (ppc_id),
  KEY idx_eng_verif (verif_status, ho_to, ho_status),
  CONSTRAINT fk_eng_ppc FOREIGN KEY (ppc_id) REFERENCES ppc_requests (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS procurements (
  id               CHAR(16) NOT NULL PRIMARY KEY,
  ppc_id           CHAR(16) NOT NULL,
  eng_id           CHAR(16) NULL,
  nama_project     VARCHAR(255) NOT NULL,
  no_tender        VARCHAR(80) NOT NULL DEFAULT '',
  procurement_pic  VARCHAR(120) NOT NULL,
  tgl_tender       DATE NOT NULL,
  vendor_diundang  TEXT NOT NULL,
  ringkasan        TEXT NULL,
  pemenang         CHAR(16) NULL,
  nilai_po         DECIMAL(18,2) NULL,
  no_po            VARCHAR(80) NOT NULL DEFAULT '',
  tgl_po           DATE NULL,
  tf_start         DATE NULL,
  tf_finish        DATE NULL,
  status           VARCHAR(40) NOT NULL DEFAULT 'Persiapan',
  progress         TINYINT UNSIGNED NOT NULL DEFAULT 0,
  created_by       VARCHAR(120) NOT NULL,
  created_at       DATETIME NOT NULL,
  updated_at       DATETIME NOT NULL,
  verif_status     VARCHAR(20) NOT NULL DEFAULT 'Working',
  verif_by         VARCHAR(120) NOT NULL DEFAULT '',
  verif_ts         DATETIME NULL,
  verif_note       TEXT NULL,
  ho_to            VARCHAR(30) NOT NULL DEFAULT '',
  ho_status        VARCHAR(20) NOT NULL DEFAULT '',
  ho_by            VARCHAR(120) NOT NULL DEFAULT '',
  ho_ts            DATETIME NULL,
  ho_note          TEXT NULL,
  KEY idx_proc_ppc (ppc_id),
  KEY idx_proc_eng (eng_id),
  KEY idx_proc_pemenang (pemenang),
  CONSTRAINT fk_proc_ppc FOREIGN KEY (ppc_id) REFERENCES ppc_requests (id),
  CONSTRAINT fk_proc_eng FOREIGN KEY (eng_id) REFERENCES eng_tenders (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS projects (
  id                CHAR(16) NOT NULL PRIMARY KEY,
  ppc_id            CHAR(16) NOT NULL,
  eng_id            CHAR(16) NULL,
  proc_id           CHAR(16) NULL,
  nama_project      VARCHAR(255) NOT NULL,
  no_po             VARCHAR(80) NOT NULL DEFAULT '',
  vendor            CHAR(16) NOT NULL,
  inspector         VARCHAR(120) NOT NULL,
  tgl_mulai         DATE NULL,
  tgl_target        DATE NULL,
  tgl_selesai       DATE NULL,
  tgl_serah_terima  DATE NULL,
  garansi_bulan     INT UNSIGNED NULL,
  garansi_akhir     DATE NULL,
  catatan           TEXT NULL,
  status            VARCHAR(40) NOT NULL DEFAULT 'Persiapan',
  progress          TINYINT UNSIGNED NOT NULL DEFAULT 0,
  created_by        VARCHAR(120) NOT NULL,
  created_at        DATETIME NOT NULL,
  updated_at        DATETIME NOT NULL,
  verif_status      VARCHAR(20) NOT NULL DEFAULT 'Working',
  verif_by          VARCHAR(120) NOT NULL DEFAULT '',
  verif_ts          DATETIME NULL,
  verif_note        TEXT NULL,
  ho_to             VARCHAR(30) NOT NULL DEFAULT '',
  ho_status         VARCHAR(20) NOT NULL DEFAULT '',
  ho_by             VARCHAR(120) NOT NULL DEFAULT '',
  ho_ts             DATETIME NULL,
  ho_note           TEXT NULL,
  KEY idx_prj_ppc (ppc_id),
  KEY idx_prj_eng (eng_id),
  KEY idx_prj_proc (proc_id),
  KEY idx_prj_vendor (vendor),
  CONSTRAINT fk_prj_ppc FOREIGN KEY (ppc_id) REFERENCES ppc_requests (id),
  CONSTRAINT fk_prj_eng FOREIGN KEY (eng_id) REFERENCES eng_tenders (id),
  CONSTRAINT fk_prj_proc FOREIGN KEY (proc_id) REFERENCES procurements (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Operations & Field Inspections
CREATE TABLE IF NOT EXISTS operations (
  id            CHAR(16) NOT NULL PRIMARY KEY,
  ppc_id        CHAR(16) NULL,
  nama_project  VARCHAR(255) NOT NULL DEFAULT '',
  judul         VARCHAR(255) NOT NULL,
  lokasi        VARCHAR(200) NOT NULL DEFAULT '',
  deskripsi     TEXT NULL,
  pic           VARCHAR(120) NOT NULL DEFAULT '',
  tim           VARCHAR(200) NOT NULL DEFAULT '',
  prioritas     VARCHAR(20) NOT NULL DEFAULT 'Medium',
  tgl_mulai     DATE NULL,
  tgl_target    DATE NULL,
  tgl_selesai   DATE NULL,
  status        VARCHAR(40) NOT NULL DEFAULT 'Not started',
  progress      TINYINT UNSIGNED NOT NULL DEFAULT 0,
  created_by    VARCHAR(120) NOT NULL,
  created_at    DATETIME NOT NULL,
  updated_at    DATETIME NOT NULL,
  verif_status  VARCHAR(20) NOT NULL DEFAULT 'Working',
  verif_by      VARCHAR(120) NOT NULL DEFAULT '',
  verif_ts      DATETIME NULL,
  verif_note    TEXT NULL,
  ho_to         VARCHAR(30) NOT NULL DEFAULT '',
  ho_status     VARCHAR(20) NOT NULL DEFAULT '',
  ho_by         VARCHAR(120) NOT NULL DEFAULT '',
  ho_ts         DATETIME NULL,
  ho_note       TEXT NULL,
  KEY idx_ops_ppc (ppc_id),
  CONSTRAINT fk_ops_ppc FOREIGN KEY (ppc_id) REFERENCES ppc_requests (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS inspections (
  id           CHAR(16) NOT NULL PRIMARY KEY,
  ops_id       CHAR(16) NULL,
  ppc_id       CHAR(16) NULL,
  ref          VARCHAR(120) NOT NULL DEFAULT '',
  tanggal      DATE NOT NULL,
  lokasi       VARCHAR(200) NOT NULL DEFAULT '',
  inspector    VARCHAR(120) NOT NULL,
  hasil        VARCHAR(40) NOT NULL,
  temuan       TEXT NULL,
  rekomendasi  TEXT NULL,
  tl_target    DATE NULL,
  tl_status    VARCHAR(30) NOT NULL DEFAULT '',
  created_by   VARCHAR(120) NOT NULL,
  created_at   DATETIME NOT NULL,
  updated_at   DATETIME NOT NULL,
  KEY idx_insp_ops (ops_id),
  KEY idx_insp_ppc (ppc_id),
  CONSTRAINT fk_insp_ops FOREIGN KEY (ops_id) REFERENCES operations (id),
  CONSTRAINT fk_insp_ppc FOREIGN KEY (ppc_id) REFERENCES ppc_requests (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Offers, Payments, Evaluations
CREATE TABLE IF NOT EXISTS offers (
  id               CHAR(16) NOT NULL PRIMARY KEY,
  ppc_id           CHAR(16) NOT NULL,
  proc_id          CHAR(16) NOT NULL,
  vendor           CHAR(16) NOT NULL,
  tgl_penawaran    DATE NULL,
  tgl_klarifikasi  DATE NULL,
  nilai            DECIMAL(18,2) NULL,
  status           VARCHAR(40) NOT NULL DEFAULT 'Diundang',
  catatan          TEXT NULL,
  created_by       VARCHAR(120) NOT NULL,
  created_at       DATETIME NOT NULL,
  updated_at       DATETIME NOT NULL,
  KEY idx_offers_proc (proc_id),
  KEY idx_offers_ppc (ppc_id),
  CONSTRAINT fk_offers_proc FOREIGN KEY (proc_id) REFERENCES procurements (id),
  CONSTRAINT fk_offers_ppc FOREIGN KEY (ppc_id) REFERENCES ppc_requests (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS payments (
  id            CHAR(16) NOT NULL PRIMARY KEY,
  ppc_id        CHAR(16) NOT NULL,
  proc_id       CHAR(16) NOT NULL,
  nama_project  VARCHAR(255) NOT NULL,
  termin        VARCHAR(120) NOT NULL,
  persen        DECIMAL(6,2) NOT NULL,
  `trigger`     DECIMAL(6,2) NOT NULL DEFAULT 0,
  nilai         DECIMAL(18,2) NOT NULL DEFAULT 0,
  status        VARCHAR(40) NOT NULL DEFAULT 'Belum Dibayar',
  tgl_ajuan     DATE NULL,
  tgl_bayar     DATE NULL,
  no_ref        VARCHAR(120) NOT NULL DEFAULT '',
  catatan       TEXT NULL,
  created_by    VARCHAR(120) NOT NULL,
  created_at    DATETIME NOT NULL,
  updated_at    DATETIME NOT NULL,
  jenis         VARCHAR(20) NOT NULL DEFAULT 'Progress',
  KEY idx_pay_proc (proc_id),
  KEY idx_pay_ppc (ppc_id),
  CONSTRAINT fk_pay_proc FOREIGN KEY (proc_id) REFERENCES procurements (id),
  CONSTRAINT fk_pay_ppc FOREIGN KEY (ppc_id) REFERENCES ppc_requests (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS evaluations (
  id              CHAR(16) NOT NULL PRIMARY KEY,
  ppc_id          CHAR(16) NULL,
  prj_id          CHAR(16) NOT NULL,
  nama_project    VARCHAR(255) NOT NULL,
  vendor          CHAR(16) NOT NULL,
  tanggal         DATE NOT NULL,
  civil           TINYINT UNSIGNED NULL,
  mechanical      TINYINT UNSIGNED NULL,
  electrical      TINYINT UNSIGNED NULL,
  plumbing        TINYINT UNSIGNED NULL,
  customize       TINYINT UNSIGNED NULL,
  others          TINYINT UNSIGNED NULL,
  administrasi    TINYINT UNSIGNED NULL,
  biaya           TINYINT UNSIGNED NULL,
  safety          TINYINT UNSIGNED NULL,
  komunikasi      TINYINT UNSIGNED NULL,
  skor_teknis     DECIMAL(5,1) NULL,
  skor_nonteknis  DECIMAL(5,1) NULL,
  skor_total      DECIMAL(5,1) NULL,
  catatan         TEXT NULL,
  created_by      VARCHAR(120) NOT NULL,
  created_at      DATETIME NOT NULL,
  updated_at      DATETIME NOT NULL,
  KEY idx_evals_prj (prj_id),
  KEY idx_evals_ppc (ppc_id),
  KEY idx_evals_vendor (vendor),
  CONSTRAINT fk_evals_prj FOREIGN KEY (prj_id) REFERENCES projects (id),
  CONSTRAINT fk_evals_ppc FOREIGN KEY (ppc_id) REFERENCES ppc_requests (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Logs, Routing, Verifications, Dispositions, Progress, Documents (polimorfik tahap 1)
CREATE TABLE IF NOT EXISTS route_logs (
  id         CHAR(16) NOT NULL PRIMARY KEY,
  ppc_id     CHAR(16) NOT NULL,
  judul      VARCHAR(255) NOT NULL,
  dari       VARCHAR(120) NOT NULL,
  dari_role  VARCHAR(40) NOT NULL,
  tujuan     VARCHAR(60) NOT NULL,
  aksi       VARCHAR(40) NOT NULL,
  catatan    TEXT NULL,
  ts         DATETIME NOT NULL,
  KEY idx_route_ppc (ppc_id, ts),
  CONSTRAINT fk_route_ppc FOREIGN KEY (ppc_id) REFERENCES ppc_requests (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS verifications (
  id         CHAR(16) NOT NULL PRIMARY KEY,
  modul      ENUM('eng', 'proc', 'prj', 'ops') NOT NULL,
  ref_id     CHAR(16) NOT NULL,
  ppc_id     CHAR(16) NULL,
  judul      VARCHAR(255) NOT NULL,
  dari       VARCHAR(120) NOT NULL,
  kepada     VARCHAR(120) NOT NULL DEFAULT '',
  aksi       VARCHAR(40) NOT NULL,
  catatan    TEXT NULL,
  ke_bagian  VARCHAR(30) NOT NULL DEFAULT '',
  ts         DATETIME NOT NULL,
  KEY idx_verif_mod_ref (modul, ref_id, ts),
  KEY idx_verif_ppc (ppc_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS dispositions (
  id         CHAR(16) NOT NULL PRIMARY KEY,
  modul      ENUM('ppc', 'eng', 'proc', 'prj', 'ops') NOT NULL,
  ref_id     CHAR(16) NOT NULL,
  ppc_id     CHAR(16) NULL,
  judul      VARCHAR(255) NOT NULL,
  dari       VARCHAR(120) NOT NULL,
  kepada     VARCHAR(120) NOT NULL,
  instruksi  TEXT NULL,
  due        DATE NULL,
  ts         DATETIME NOT NULL,
  KEY idx_dispo_mod_ref (modul, ref_id, ts),
  KEY idx_dispo_ppc (ppc_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS progress_logs (
  id         CHAR(16) NOT NULL PRIMARY KEY,
  modul      ENUM('eng', 'proc', 'prj', 'ops') NOT NULL,
  ref_id     CHAR(16) NOT NULL,
  ppc_id     CHAR(16) NULL,
  tanggal    DATE NOT NULL,
  persen     TINYINT UNSIGNED NOT NULL,
  deskripsi  TEXT NOT NULL,
  catatan    TEXT NULL,
  `by`       VARCHAR(120) NOT NULL,
  ts         DATETIME NOT NULL,
  tahapan    VARCHAR(160) NOT NULL DEFAULT '',
  KEY idx_prog_mod_ref (modul, ref_id, tanggal),
  KEY idx_prog_ppc (ppc_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS documents (
  id         CHAR(16) NOT NULL PRIMARY KEY,
  modul      ENUM('ppc', 'eng', 'proc', 'offers', 'prj', 'pay', 'ops', 'insp') NOT NULL,
  ref_id     CHAR(16) NOT NULL,
  ppc_id     CHAR(16) NULL,
  kategori   VARCHAR(100) NOT NULL,
  nama_file  VARCHAR(255) NOT NULL,
  file_path  VARCHAR(500) NOT NULL,
  mime       VARCHAR(150) NOT NULL,
  size       BIGINT UNSIGNED NOT NULL,
  `by`       VARCHAR(120) NOT NULL,
  ts         DATETIME NOT NULL,
  KEY idx_docs_mod_ref (modul, ref_id, ts),
  KEY idx_docs_ppc (ppc_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS activity_log (
  id     BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  ts     DATETIME NOT NULL,
  `user` VARCHAR(120) NOT NULL,
  aksi   VARCHAR(80) NOT NULL,
  modul  VARCHAR(40) NOT NULL,
  `ref`  VARCHAR(60) NOT NULL DEFAULT '',
  KEY idx_log_ts (ts),
  KEY idx_log_modul (modul, `ref`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;
