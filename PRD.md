# PRD — Sistem Facility Management (Remake dari Google Apps Script)

**Sumber:** hasil bedah langsung dari `Code.gs` + `Index.html` (sistem yang berjalan sekarang di Google Apps Script + Google Sheets).
**Tujuan dokumen:** jadi dasar membangun ulang sistem yang sama menggunakan bahasa pemrograman mandiri + database **MySQL**.

---

## 1. Latar Belakang

Sistem saat ini adalah web app internal kantor untuk administrasi proyek fasilitas: mulai dari surat permohonan masuk, proses rekayasa (engineering), pengadaan/tender vendor, pelaksanaan proyek, pekerjaan operasional lapangan, sampai evaluasi performa vendor dan penjadwalan pembayaran. Database-nya Google Sheets, file disimpan di Google Drive, dan seluruh logika ada di satu file `Code.gs` yang diakses lewat satu pintu RPC (`google.script.run`). Sistem ini akan dibangun ulang dengan tech stack mandiri agar lepas dari batasan skala/kuota Apps Script, dengan **database MySQL**.

## 2. Tujuan Remake

- Memindahkan seluruh fitur & aturan bisnis yang sudah terbukti dipakai, tanpa regresi fungsi.
- Database dari Google Sheets → **MySQL** (relasional, dengan foreign key yang benar).
- File dokumen dari Google Drive → penyimpanan file mandiri (server/object storage).
- Sesi login dari Google `CacheService` → mekanisme sesi/JWT mandiri.
- Membuka jalan untuk pengembangan lanjutan yang sulit dilakukan di Apps Script (laporan lebih kaya, integrasi pihak ketiga, dsb).

## 3. Lingkup

- **Termasuk:** seluruh modul & alur kerja yang sudah ada di sistem sekarang (lihat bagian 6–8).
- **Di luar lingkup tahap awal:** fitur baru yang belum ada di sistem lama (dibahas terpisah setelah remake dasar selesai dan berjalan stabil).

## 4. Pengguna & Peran (Role)

Sistem memakai **11 peran** berbasis departemen (fungsi `baseRole_`, `isSectionMgr_`):

| Peran dasar | Bagian | Varian Manager |
|---|---|---|
| ADMIN | Akses penuh semua modul, pengaturan, dan penghapusan data | — |
| PPC | Penerima/penginput surat masuk (incoming request) | PPC_MGR |
| ENGINEERING | Rekayasa: gambar, BoQ, dokumen tender | ENGINEERING_MGR |
| PROCUREMENT | Pengadaan: undangan tender, evaluasi, PO | PROCUREMENT_MGR |
| PROJECT | Pelaksanaan & inspeksi proyek | PROJECT_MGR |
| OPERATION | Pekerjaan operasional lapangan (work order) | OPERATION_MGR |

**Aturan akses:**
- Staf hanya boleh mengerjakan record yang PIC-nya dirinya sendiri (atau yang belum didisposisikan), dan tidak bisa mengganti PIC sendiri.
- Manager bagian: boleh mengerjakan semua record bagiannya, mendisposisikan (assign) pekerjaan ke staf, menyetujui/mengembalikan hasil kerja, menerima/menolak permohonan masuk & serah-terima dari bagian lain.
- Hanya Administrator yang boleh: kelola Users, Master Dropdown, Hari Libur, Bobot Penilaian Vendor, dan menghapus data (project/tender/PO/dsb beserta data turunannya).
- User tidak bisa mengubah role/status aktif akun miliknya sendiri, atau menghapus akunnya sendiri.

## 5. Alur Kerja Utama (Business Process)

```
Surat masuk (PPC)
  → diteruskan (Forward to) ke: Engineering / Operations / Procurement / Project / Others
  → manager bagian tujuan: Terima / Tolak / Alihkan ke bagian lain
  → [Engineering] buat dokumen tender → kerjakan → Selesai → (opsional) serah-terima ke Procurement
  → [Procurement] undang vendor → tawar & evaluasi → tentukan pemenang + terbit PO → (opsional) serah-terima ke Project
  → [Project] eksekusi → progress → Selesai → Serah Terima ke klien → masa Garansi
  → [Operations] work order lapangan → [Field Inspections] hasil + temuan + tindak lanjut
  → Evaluasi vendor diinput saat Project → jadi skor performa vendor (dipakai utk kelayakan tender berikutnya)
  → Pembayaran dijadwalkan bertahap berdasar nilai PO & capaian progress
```

**Sub-alur verifikasi** (berlaku di Engineering, Procurement, Project, Operations):
`Working → Submitted (staf, otomatis saat progress 100% / status diubah selesai) → Approved / Returned (manager)`

**Sub-alur serah-terima (handover) antar bagian:**
`Pending → Accepted / Rejected (manager bagian penerima)` — record di bagian berikutnya (mis. Procurement) baru bisa dibuat setelah handover diterima.

## 6. Modul & Fitur

| # | Modul | Ringkasan fungsi |
|---|---|---|
| 1 | **Dashboard** | KPI ringkas per modul (total/aktif/selesai/rata-rata progress), daftar pekerjaan **Terlambat** & **Jatuh tempo ≤7 hari**, daftar **"Pekerjaan saya"** (sesuai PIC), ringkasan beban tim (khusus manager), ringkasan pembayaran siap/diajukan/sudah dibayar, ringkasan temuan inspeksi terbuka, ringkasan kelayakan & ranking vendor |
| 2 | **Project Search** | Cari lintas modul (PPC/Engineering/Procurement/Project) berdasarkan nama proyek, nomor dokumen, dinas, PIC, nomor tender/PO, nama vendor |
| 3 | **Manager Inbox** | Antrean keputusan untuk manager: permohonan masuk (pending/ditolak/sudah diputuskan), hasil kerja staf menunggu verifikasi, serah-terima menunggu diterima/ditolak |
| 4 | **PPC (Incoming Request)** | Input surat masuk: nama proyek, no. surat, dinas pemohon, PIC dinas, tgl masuk & target, deskripsi, tujuan (forward to) |
| 5 | **Engineering** | Dokumen tender: PIC engineer, tgl mulai/selesai (hari kerja dihitung otomatis), estimasi harga, status & progress, revisi nomor dokumen |
| 6 | **Procurement** | Undangan vendor (multi-pilih, vendor tidak layak diblokir), ringkasan tender, pemenang, nilai & nomor PO, rentang waktu pelaksanaan (time frame) |
| 7 | **Project** | Eksekusi: PIC inspector, tanggal mulai/target/selesai/serah-terima, masa garansi (bulan → tanggal akhir garansi otomatis) |
| 8 | **Operations** | Work order lapangan: judul, lokasi, deskripsi, PIC, tim, prioritas (Low/Medium/High), tanggal mulai/target/selesai |
| 9 | **Field Inspections** | Hasil inspeksi (Conforming / Minor findings / Major findings), temuan & rekomendasi, target & status tindak lanjut |
| 10 | **Vendor Performance** | Master data vendor, ranking berdasar skor rata-rata (teknis & non-teknis), status kelayakan (LAYAK/TIDAK LAYAK/BELUM dinilai), riwayat evaluasi per vendor |
| 11 | **Document Management** | Upload/lihat/hapus dokumen per record, dikelompokkan per kategori per modul, visibilitas dokumen mengikuti rantai alur (lihat 7.6) |
| 12 | **Progress Tracking** | Catatan progress bertahap (tanggal, persen, deskripsi, tahapan opsional) per record di Engineering/Procurement/Project/Operations |
| 13 | **Payment Scheduling** | Skema pembayaran bertahap otomatis (DP, Termin 1–2, Pelunasan, Retensi/Garansi), status Belum Dibayar → Diajukan → Dibayar |
| 14 | **Reports (cetak/PDF)** | Ringkasan satu proyek penuh: data tiap tahap, histori progress, evaluasi vendor, pembayaran, jumlah dokumen |
| 15 | **Users (Admin)** | Kelola akun staf: username, nama, role, status aktif, ganti password |
| 16 | **Master Dropdown Lists (Admin)** | Kelola daftar pilihan: Dinas, PIC per dinas, Tujuan PPC, Kategori Vendor, kategori dokumen per modul, tahapan per modul + bobotnya |
| 17 | **Holidays (Admin)** | Daftar tanggal libur, dipakai untuk hitung hari kerja |
| 18 | **Scoring Weights (Admin)** | Bobot teknis vs non-teknis, bobot tiap aspek penilaian vendor, ambang batas kelayakan vendor, kode & format penomoran tender, default persen retensi |
| 19 | **My Account** | Ganti password sendiri |

## 7. Aturan Bisnis Penting (temuan dari bedah kode)

1. **Penomoran otomatis**: nomor PPC & nomor tender format `001/KODE/TAHUN[/Rev.0]`, counter berjalan per kode per tahun.
2. **Hari kerja**: dihitung otomatis dari tanggal mulai–selesai, mengecualikan Sabtu/Minggu dan tanggal di daftar Holidays.
3. **Hak kerja (PIC)**: staf hanya bisa mengedit record yang PIC-nya dirinya; manager bebas mengedit semua record bagiannya.
4. **Auto-submit verifikasi**: jika staf (bukan manager) mengubah status jadi "selesai" atau progress mencapai 100%, status otomatis diturunkan ke status "sedang direview" dan dikirim ke manager untuk persetujuan — staf tidak bisa menyelesaikan pekerjaan sendiri secara final.
5. **Gerbang antar-tahap**: tahap berikutnya (mis. Procurement) tidak bisa dibuat sebelum (a) permohonan PPC diterima oleh bagian tujuan, dan (b) jika memakai jalur serah-terima, serah-terima dari tahap sebelumnya sudah diterima manager.
6. **Kelayakan vendor**: skor dihitung dari rata-rata evaluasi (bobot teknis/non-teknis & bobot per aspek, semua dapat diatur), dibandingkan ke ambang batas kelayakan. Vendor "TIDAK LAYAK" diblokir dari undangan tender baru, kecuali oleh Administrator.
7. **Pemenang tender** wajib salah satu dari vendor yang diundang; menetapkan pemenang mewajibkan nilai & nomor PO diisi.
8. **Perubahan nilai PO** setelah pembayaran dijadwalkan akan menyesuaikan ulang nilai termin yang belum dibayar secara proporsional.
9. **Total persentase termin pembayaran** tidak boleh melebihi 100% dari nilai PO.
10. **Retensi/garansi**: persentase retensi default (bisa diubah di Pengaturan) dipotong dari termin pelunasan dan dijadikan termin terpisah yang cair saat progress 100%.
11. **Visibilitas dokumen** mengikuti rantai alur: dokumen tahap sebelumnya ikut terlihat di tahap berikutnya (mis. dokumen PPC & Engineering ikut terlihat di Procurement), sesuai hak baca role.
12. **Batas ukuran upload file**: kode membatasi 12 MB per file, namun pesan error yang ditampilkan ke pengguna menyebut "lebih dari 10 MB" — perlu diselaraskan saat remake (pakai satu angka yang konsisten).
13. **Vendor tidak bisa dihapus** (agar riwayat evaluasi tidak hilang) — hanya bisa dinonaktifkan.
14. **Penghapusan data** (project/tender/PO/work order) hanya oleh Administrator, dan diblokir jika masih ada data turunan yang belum dihapus (atau memakai mode "hapus lengkap" yang menghapus semua turunannya sekaligus, dengan pratinjau jumlah data yang akan terhapus).

## 8. Keamanan & Non-fungsional

| Aspek | Perilaku sistem sekarang |
|---|---|
| Autentikasi | Username + password, hash SHA-256 + salt per user |
| Percobaan login gagal | Terkunci 10 menit setelah 5 kali gagal berturut-turut |
| Sesi login | Token sesi berlaku maksimal 4 jam di server; logout otomatis di klien setelah 30 menit tanpa aktivitas |
| Audit log | Semua aksi penting (login, tambah/ubah/hapus, upload, progress, verifikasi, dsb) dicatat dengan waktu & pelaku |
| Cache data | Data di-cache untuk mempercepat pembacaan, otomatis invalidasi saat ada perubahan |
| Bahasa | UI sudah dalam Bahasa Inggris (field internal masih memakai nama Bahasa Indonesia, sudah ada riwayat migrasi istilah) |

## 9. Entitas Data (ringkasan — detail skema teknis ada di `design.md`)

| Entitas | Fungsi |
|---|---|
| Users | Akun & role staf |
| Master | Semua dropdown list & bobot tahapan |
| Vendors | Master data vendor |
| Holidays | Tanggal libur |
| Settings | Parameter pengaturan sistem |
| PPC | Surat permohonan masuk |
| Engineering (ENG) | Dokumen tender/rekayasa |
| Procurement (PROC) | Proses pengadaan & PO |
| Project (PRJ) | Eksekusi & serah terima proyek |
| Operations (OPS) | Work order lapangan |
| Inspections (INSP) | Hasil inspeksi lapangan |
| Offers (OFFERS) | Penawaran vendor per tender |
| Payments (PAY) | Jadwal & status pembayaran |
| Evaluations (EVALS) | Skor evaluasi vendor per proyek |
| Route (ROUTE) | Riwayat forward/terima/tolak permohonan |
| Verification (VERIF) | Riwayat submit/approve/return/handover |
| Disposition (DISPO) | Riwayat penugasan (assign) manager ke staf |
| Progress (PROGRESS) | Riwayat progress per record |
| Documents (DOCS) | Metadata file terupload |
| Log (LOG) | Log aktivitas umum |

## 10. Keputusan Teknologi (sejauh ini)

- **Database:** MySQL (sudah diputuskan).
- **Backend/frontend:** belum diputuskan — opsi dibahas di `design.md`.
- **Penyimpanan file:** menggantikan Google Drive — opsi dibahas di `design.md`.

## 11. Pertanyaan Terbuka / Perlu Konfirmasi

- Apakah tampilan (UI) ingin dipertahankan persis seperti sekarang, atau didesain ulang (lihat referensi "Synchro" yang pernah disebutkan)?
- Apakah dokumen tetap disimpan di server sendiri, atau dipindah ke layanan cloud storage (S3-compatible, dsb)?
- Apakah proses migrasi data dari Google Sheets ke MySQL dilakukan sekali (big-bang) atau berdampingan (dua sistem jalan bersamaan) selama masa transisi?
