# DMI Digital Secretariat — 1.1.0-rc.1

**Status:** kandidat rilis untuk staging. GitHub Actions pada PR telah lulus untuk 21 pengujian otomatis, production build, audit dependency, dan 3 browser end-to-end tests. Belum siap untuk produksi sebelum UAT staging, verifikasi OAuth, audit aksesibilitas/performa, dan restore drill. Mulai dari [panduan operasional terbaru](docs/OPERATIONS.md), [kontrak API](docs/API.md), [catatan rilis](docs/RELEASE_NOTES.md), dan [matriks pengujian](docs/ACCEPTANCE.md). Panduan lama di bawah bersifat referensi; untuk produksi ikuti konfigurasi HTTPS pada docs/OPERATIONS.md.

Aplikasi internal pengelolaan program DMI dengan frontend React/Vite dan REST API Express. Sumber data bisnis adalah database SQLite server; frontend tidak menggunakan localStorage sebagai database.

## Kebutuhan
- Node.js 22+ (Node.js 24 direkomendasikan untuk paket ini)
- npm

## Menjalankan di Windows (lokal)
1. Buat folder baru, misalnya `Project Website DMI\dmi-digital-secretariat-fullstack-release`, lalu ekstrak ZIP langsung ke folder itu. Pastikan `package.json` ada tepat di folder yang menjadi current directory PowerShell. Periksa dengan `Test-Path .\package.json` — hasilnya harus `True`.
2. Instal dependency: `npm install`. Paket `esbuild` dan `better-sqlite3` sudah tercantum pada `allowScripts` project agar dependency yang memerlukan binary dapat menyiapkannya. Jika npm masih menampilkan install-script warning, periksa `npm install-scripts ls` di root project; jangan jalankan perintah approve dari folder yang tidak memiliki `package.json` project.
3. Buat `.env`: `Copy-Item .env.example .env`.
4. **Pilih database sebelum menjalankan aplikasi.** Database tidak disertakan di dalam ZIP.

   **Pilihan A — instalasi baru:** buat Administrator pertama hanya jika database masih kosong:

   ```powershell
   $env:BOOTSTRAP_ADMIN_NAME = "Admin DMI"
   $env:BOOTSTRAP_ADMIN_EMAIL = "admin@dmi.or.id"
   $env:BOOTSTRAP_ADMIN_PASSWORD = "GantiDenganPasswordKuatUnik12KarakterAtauLebih!"
   npm run create-admin
   Remove-Item Env:BOOTSTRAP_ADMIN_NAME
   Remove-Item Env:BOOTSTRAP_ADMIN_EMAIL
   Remove-Item Env:BOOTSTRAP_ADMIN_PASSWORD
   ```

   Ganti password contoh dengan password kuat dan unik milikmu; jangan kirim atau commit password.

   **Pilihan B — pertahankan data sebelumnya:** sebelum menjalankan `create-admin` atau server di project baru, hentikan server lama dan buat backup file database lama. Lalu salin file `server\data\dmi.sqlite` dari project lama ke project baru. Contoh PowerShell (sesuaikan `$oldProject` dengan lokasi yang benar):

   ```powershell
   $oldProject = "..\dmi-digital-secretariat-backend-stage1"
   New-Item -ItemType Directory -Force .\server\data | Out-Null
   Copy-Item "$oldProject\server\data\dmi.sqlite" .\server\data\dmi.sqlite
   ```

   Gunakan hanya database yang telah diverifikasi dan backup yang aman. Bila database lama sudah berisi Administrator, **jangan** jalankan `npm run create-admin` lagi. Salin `.env` lama hanya setelah memeriksa nilai konfigurasinya. Jangan menghapus database lama untuk menyelesaikan error startup.

5. Jalankan pemeriksaan sintaks dan tes API: `npm run check`, lalu `npm run test:api`. Setelah keduanya lolos, jalankan API dan frontend: `npm run dev:all`.
6. Buka `http://localhost:5173`, login dengan akun Administrator yang dibuat tadi. API health: `http://127.0.0.1:4000/api/health`.
7. Sebelum memakai data nyata atau deployment, jalankan `npm run build` dan pastikan `npm run test:api` lulus. Jika lupa password, hubungi Administrator untuk reset akun.

Database berada di `server/data/dmi.sqlite`. Backup file database dan simpan `.env` dengan aman. Jangan taruh database atau `.env` di public folder.

## Operasi dan akses
- Tidak ada mode demo, akun demo, maupun pendaftaran publik. Administrator membuat akun melalui menu Pengguna & Akses.
- Password diproses bcrypt di server; cookie sesi HttpOnly tidak dapat dibaca JavaScript. Login dibatasi percobaan, sesi memiliki batas waktu, dan perubahan password mencabut semua sesi.
- Administrator mengelola akun, reset password dan akses administratif. Staff/Supervisor melakukan kerja operasional. Pimpinan baca-saja. Server tetap memeriksa izin untuk setiap operasi, tidak hanya menyembunyikan tombol. Kebijakan role ini perlu dikonfirmasi resmi dengan DMI.
- Semua perubahan bisnis dikirim ke API dan database. Browser melakukan refresh ke data server sesudah mutasi.
- Progress kegiatan adalah histori append-only. Rapat boleh tanpa program. Absensi mendukung peserta eksternal. Dokumen menyimpan metadata dan link Google Drive yang tervalidasi; file tidak diunggah/disimpan oleh server.

## Build dan menjalankan hasil build satu-origin
```powershell
npm run build
$env:NODE_ENV = "production"
npm start
```
Express melayani `dist/` dan API dari origin yang sama. Untuk deployment sungguhan, jalankan di balik HTTPS, atur `FRONTEND_ORIGINS` ke origin domain yang tepat, gunakan storage persisten untuk SQLite, siapkan backup/monitoring, review matriks role, dan jalankan audit dependency. Untuk multi-instance atau kebutuhan transaksi/backup yang lebih kompleks, gunakan database terkelola seperti PostgreSQL.

## Catatan keterbatasan
- QR/barcode check-in belum memiliki alur token publik: halaman ini mencatat check-in peserta melalui staf login. Jangan mengklaim bahwa scanner QR publik sudah terintegrasi.
- Dokumen tidak di-upload otomatis ke Google Drive; sistem hanya menyimpan tautan yang dimasukkan pengguna.
- Penggunaan produksi masih memerlukan deployment HTTPS, backup terjadwal, uji keamanan operasional, dan verifikasi aturan hak akses DMI.


## Branding DMI

Logo resmi DMI digunakan sebagai emblem aplikasi pada sidebar, header mobile, status/loading screen, serta favicon browser. Logo lengkap digunakan pada halaman login. Palet visual utama mengikuti aset logo: hijau `#0F8040`, kuning `#F6D015`, dan charcoal `#231F20`. Perubahan branding ini terbatas pada presentasi frontend dan tidak mengubah endpoint, autentikasi, aturan akses, atau skema database.
