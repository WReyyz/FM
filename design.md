# design.md — Rancangan Teknis Remake Sistem Facility Management

Pasangan dokumen ini dari `PRD.md`. Dokumen ini fokus ke **bagaimana** membangunnya: arsitektur, skema database MySQL, pemetaan API, dan desain tampilan.

---

## 1. Arsitektur Tingkat Tinggi

Pola yang dipakai sistem lama sudah bagus secara konsep: **satu pintu RPC** (`rpc(token, method, args)`) yang memanggil kumpulan *handler* (`H`), dengan validasi hak akses & aturan bisnis terpusat (`HOOK` per entitas). Pola ini bisa dipertahankan, hanya medium transportnya yang berubah:

```
Browser (SPA, HTML/CSS/JS — bisa dipakai ulang hampir apa adanya)
        │  fetch() ke REST API (menggantikan google.script.run)
        ▼
Backend API (bahasa pemrograman pilihan — lihat §2)
        │  query SQL
        ▼
MySQL (menggantikan Google Sheets)
        │
        └─ File storage (menggantikan Google Drive — lihat §6)
```

Frontend (`Index.html`) adalah SPA vanilla-JS tanpa framework, dengan router sederhana (`go(k)`), form builder generik (`buildForm`), dan komponen UI (modal, tabel, badge, dsb) yang sudah ditulis sendiri. Karena tidak bergantung pada API khusus Apps Script di luar `google.script.run` dan `api()` (satu fungsi pembungkus), **frontend ini bisa dipakai ulang hampir 90%** — cukup ganti fungsi `api()` agar memanggil REST endpoint, bukan RPC Apps Script.

## 2. Pilihan Tech Stack Backend

| Opsi | Kelebihan untuk kasus ini |
|---|---|
| **Node.js + Express** | Paling dekat dengan gaya kode JS yang sudah ada di `Code.gs` (banyak logika bisa diterjemahkan hampir 1:1), ekosistem driver MySQL matang (`mysql2`) |
| **PHP + Laravel** | Hosting murah banyak tersedia, ORM (Eloquent) mempercepat kerja relasi antar tabel |
| **Python + Django/Flask** | Baik bila ke depan ingin fitur analitik/laporan lebih canggih |

**Rekomendasi:** Node.js + Express — karena pola `HOOK`/`H` di `Code.gs` sudah berupa objek berisi fungsi JS, migrasinya paling langsung tanpa menulis ulang logika dari nol dalam bahasa lain.

## 3. Skema Database MySQL

Setiap sheet di `SHEETS` (Code.gs) dipetakan 1:1 ke tabel, dengan `id` string (format `prefix_<uuid10>`) dipertahankan sebagai **CHAR(16) PRIMARY KEY** (tidak perlu diubah ke auto-increment — sudah unik & dipakai sebagai referensi di banyak tempat), kolom tanggal/angka yang di sheet disimpan sebagai teks diubah ke tipe asli (`DATE`, `DECIMAL`, `TINYINT`, dst).

| Tabel MySQL | Dari sheet | Kolom kunci & relasi |
|---|---|---|
| `users` | Users | `id` PK; `username` UNIQUE; `role` ENUM(11 nilai) |
| `master_options` | Master | `id` PK; index pada (`kategori`, `parent`) |
| `vendors` | Vendors | `id` PK; `nama` UNIQUE |
| `holidays` | Holidays | `id` PK; `tanggal` DATE UNIQUE |
| `settings` | Settings | `key` PK (VARCHAR), `value` |
| `ppc_requests` | PPC | `id` PK; index pada `tujuan`, `terima_status` |
| `eng_tenders` | ENG | `id` PK; FK `ppc_id → ppc_requests.id`; `no_tender` UNIQUE |
| `procurements` | PROC | `id` PK; FK `ppc_id`, FK `eng_id → eng_tenders.id` (nullable) |
| `projects` | PRJ | `id` PK; FK `ppc_id`, `eng_id`, `proc_id` (nullable) |
| `operations` | OPS | `id` PK; FK `ppc_id` (nullable) |
| `inspections` | INSP | `id` PK; FK `ops_id` (nullable), `ppc_id` |
| `offers` | OFFERS | `id` PK; FK `proc_id`, `ppc_id` |
| `payments` | PAY | `id` PK; FK `proc_id`, `ppc_id` |
| `evaluations` | EVALS | `id` PK; FK `prj_id → projects.id`, `ppc_id` |
| `route_logs` | ROUTE | `id` PK; FK `ppc_id` |
| `verifications` | VERIF | `id` PK; `modul` ENUM + `ref_id` (polimorfik, lihat catatan) |
| `dispositions` | DISPO | `id` PK; `modul` + `ref_id` (polimorfik) |
| `progress_logs` | PROGRESS | `id` PK; `modul` + `ref_id` (polimorfik) |
| `documents` | DOCS | `id` PK; `modul` + `ref_id` (polimorfik); `file_path` menggantikan `file_id` Drive |
| `activity_log` | LOG | tanpa PK khusus (auto-increment `id` baru) |

**Catatan soal relasi "polimorfik"** (`modul` + `ref_id` menunjuk ke salah satu dari beberapa tabel berbeda — dipakai di VERIF, DISPO, PROGRESS, DOCS): ini pola yang sama persis dipakai di sistem lama, dan paling cepat untuk migrasi 1:1. Kalau nanti mau pengetatan integritas relasional, alternatifnya adalah membuat kolom FK terpisah per modul (`eng_id`, `proc_id`, `prj_id`, `ops_id` nullable) di keempat tabel itu — lebih "benar" secara desain database, tapi menambah kompleksitas. Rekomendasi tahap pertama: pertahankan pola lama, validasi `ref_id` tetap dilakukan di level aplikasi (sama seperti sekarang).

### Enum penting
```sql
role ENUM('ADMIN','PPC','ENGINEERING','PROCUREMENT','PROJECT','OPERATION',
           'PPC_MGR','ENGINEERING_MGR','PROCUREMENT_MGR','PROJECT_MGR','OPERATION_MGR')
```
Status per modul (ppc/eng/proc/prj/ops/offers/pay) sebaiknya tetap VARCHAR + validasi di aplikasi (bukan ENUM SQL), karena daftar status bisa berubah dan sebagian berasal dari Master Dropdown yang dikelola admin.

## 4. Autentikasi & Sesi

Pengganti `CacheService` (sesi 4 jam, token UUID):

- **Opsi A — Session table MySQL**: tabel `sessions (token CHAR(64) PK, user_id, payload JSON, expires_at DATETIME)`, paling dekat 1:1 dengan perilaku sekarang (mudah di-invalidate/logout).
- **Opsi B — JWT**: token stateless berisi `{id, username, nama, role}`, masa berlaku 4 jam, tidak perlu tabel sesi, tapi logout "paksa" (hapus sesi dari server) jadi lebih rumit.

**Rekomendasi:** Opsi A (session table), karena sistem sekarang mengandalkan server bisa langsung mencabut sesi (logout), dan skalanya (pengguna internal kantor) kecil sehingga query tambahan tidak masalah.

Hash password: pertahankan **SHA-256 + salt per user** persis seperti sekarang, atau upgrade ke `bcrypt`/`argon2` (lebih tahan brute-force) — disarankan upgrade karena ini titik paling kritikal dari sisi keamanan.

Lockout 5x gagal → 10 menit: disimpan di tabel/key cache sederhana (Redis opsional, atau kolom `failed_attempts` + `locked_until` di tabel `users`).

## 5. Pemetaan Method RPC → REST Endpoint

| Method RPC lama | Endpoint baru |
|---|---|
| `login` | `POST /api/auth/login` |
| `logout` | `POST /api/auth/logout` |
| `bootstrap` | `GET /api/bootstrap` |
| `dashboard` | `GET /api/dashboard` |
| `list` (per entitas) | `GET /api/:entity` (query `?filter[kolom]=nilai`) |
| `save` | `POST /api/:entity` (baru) / `PUT /api/:entity/:id` (ubah) |
| `remove` | `DELETE /api/:entity/:id` |
| `search` | `GET /api/search?q=` |
| `chain` | `GET /api/chain/:ppcId` |
| `report` | `GET /api/report/:ppcId` |
| `progressList` / `progressAdd` / `progressDelete` | `GET/POST /api/progress/:modul/:refId`, `DELETE /api/progress/:id` |
| `docsList` / `docUpload` / `docDownload` / `docDelete` | `GET/POST /api/docs/:modul/:refId`, `GET /api/docs/:id/file`, `DELETE /api/docs/:id` |
| `route` / `routeList` / `incoming` | `POST /api/route/:ppcId`, `GET /api/route/:ppcId/history`, `GET /api/incoming` |
| `verify` / `verifList` / `inbox` | `POST /api/verify/:modul/:refId`, `GET /api/verify/:modul/:refId/history`, `GET /api/inbox` |
| `assign` / `dispoList` | `POST /api/assign/:modul/:refId`, `GET /api/dispositions/:modul/:refId` |
| `payList` / `payDefault` | `GET /api/pay/:procId`, `POST /api/pay/:procId/default` |
| `vendorPerf` | `GET /api/vendors/performance` |
| `purgePreview` / `purge` | `GET /api/purge/:modul/:id/preview`, `DELETE /api/purge/:modul/:id` |
| `masterSeed` | `POST /api/master/seed` (admin) |
| `changePassword` | `POST /api/account/password` |
| `saveSettings` | `POST /api/settings` |
| `peekNo` | `GET /api/next-number` |
| `newRevision` | `POST /api/eng/:id/revise` |

Seluruh validasi hak akses (`can_`, `need_`, `isSectionMgr_`, `canWork_`) dan aturan bisnis per entitas (`HOOK[k]`) dipindah jadi *middleware* + *service layer* di backend baru — strukturnya (per-entitas, dipanggil sebelum simpan) bisa dipertahankan apa adanya.

## 6. Penyimpanan Dokumen

Pengganti Google Drive (folder per proyek, akses lewat server agar tetap privat):

- **Opsi A — Disk server + tabel metadata**: file disimpan di folder server (mis. `/storage/docs/<ppc_id>/`), path disimpan di `documents.file_path`. Sederhana, cocok untuk kebutuhan internal kantor.
- **Opsi B — Object storage (S3-compatible)**: lebih tahan kalau server di-*redeploy*/diganti, tapi menambah dependensi layanan eksternal.

**Rekomendasi tahap pertama:** Opsi A, karena setara dengan pola sekarang (folder per `ppc_id`) dan tidak menambah biaya langganan. Endpoint download tetap melalui server (bukan URL publik langsung) agar aturan visibilitas dokumen (`DOCREAD`) tetap bisa ditegakkan persis seperti sekarang.

## 7. Desain Tampilan (UI)

Tampilan sekarang sudah cukup matang: tema terang, sidebar gelap teal (`--rail:#14323a`), font IBM Plex Sans, komponen tabel-jadi-kartu di mobile, modal, badge status berwarna, stepper alur. Dua pilihan:

1. **Pertahankan tampilan & palet warna saat ini** — paling hemat waktu karena HTML/CSS bisa dipakai ulang langsung.
2. **Desain ulang mengikuti referensi "Synchro"** (tema terang, tombol hitam, font bersih, sidebar bergaya task-manager) — perlu membangun ulang CSS, tapi struktur komponen & form builder tetap bisa dipakai.

*(Tandai salah satu sesuai keputusan Anda — bagian ini masih terbuka, lihat §11 PRD.)*

## 8. Rencana Migrasi Data

1. Jalankan backend baru berdampingan dengan sistem lama (tidak mematikan Apps Script dulu).
2. Ekspor tiap sheet ke CSV/JSON, import ke tabel MySQL yang sepadan (lihat §3) — jalankan skrip migrasi satu kali.
3. Unduh seluruh file dari folder Google Drive, pindahkan ke penyimpanan baru sesuai §6, perbarui `documents.file_path`.
4. Uji satu siklus penuh (PPC → Engineering → Procurement → Project → Payment) di sistem baru dengan data hasil migrasi.
5. Setelah stabil, alihkan pengguna ke sistem baru; sistem Apps Script dijadikan arsip (read-only) untuk sementara.

## 9. Hal yang Masih Perlu Diputuskan

- Bahasa pemrograman backend final (§2).
- Opsi penyimpanan dokumen (§6).
- Arah desain UI (§7).
- Hosting (VPS, shared hosting, atau cloud) untuk server + MySQL.
