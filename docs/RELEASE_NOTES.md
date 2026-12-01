# DMI Digital Secretariat — 1.1.0-rc.1

## Dasar dan status
PRD v1.0 (draft 1 Desember 2026), catatan ERD dan ZIP kode yang dilampirkan. ZIP kode mencantumkan schema 10 tabel, tanpa OAuth; PRD/ERD mencantumkan 11 tabel. Release candidate ini mempertahankan modul bisnis dan visual DMI dari source, menambahkan tabel serta alur Google OAuth opsional, dan menguatkan keamanan dan konsistensi data. Bukan deployment produksi tersertifikasi. PRD belum disahkan.

## Arsitektur dan alasan
React 18/Vite dipertahankan untuk kompatibilitas source dan biaya migrasi rendah; tidak mengklaim paling baru atau terbaik universal. Express 5, Zod, bcrypt dan SQLite WAL dipertahankan untuk satu instance, database lokal persisten, REST dan prepared statements. Pisahkan client API ke `src/api.js`, OAuth ke `server/oauth.js`, dan policy pure ke `server/security.js`. UI yang sudah ada menggunakan aset resmi hijau/kuning DMI, skala tipografi dan focus states; modal sekarang memakai focus trap dan restore focus. Status sistem menguji health nyata. Belum refactor seluruh halaman monolitik; rencana berikutnya memecah page components dan data pagination berdasarkan ukuran dataset. Tidak mengklaim WCAG AA tanpa audit browser.

Rujukan: https://expressjs.com/en/advanced/best-practice-security/ ; https://sqlite.org/whentouse.html ; https://developers.google.com/identity/openid-connect/openid-connect ; https://developers.google.com/identity/gsi/web/guides/verify-google-id-token ; https://github.com/dcodeIO/bcrypt.js (batas bcrypt 72 byte). SQLite cocok untuk low writer concurrency, bukan multi-instance write intensive. Evaluasi PostgreSQL dengan pengukuran beban. `/api/bootstrap` masih full dataset untuk kompatibilitas MVP, bukan desain optimal untuk dataset besar.

## Perubahan kebijakan yang memerlukan persetujuan
- PRD menyebut panjang password 4–128, ZIP aktual 12–128. RC mempertahankan minimum 12 dan menambah batas 72 byte UTF-8 untuk mencegah silent truncation bcrypt; login lama tidak diubah. Evaluasi Argon2id/keperluan password panjang melalui migrasi terpisah.
- Google auto-link hanya untuk email terverifikasi yang Google berwenang atasnya (Gmail atau Workspace `hd`), akun internal aktif dengan email cocok, dan subject belum tertaut akun lain. Ini lebih ketat dari teks PRD; akun Google pihak ketiga tanpa `hd` tetap bisa login password. Perubahan email akun atau re-link subject memerlukan prosedur admin terkontrol; tidak ada auto-rebind. OAuth hanya diaktifkan setelah seluruh config diisi.
- Program/PIC dan role sistem tetap mengikuti matriks MVP; tidak ada pembatasan per-PIC baru. Privasi data bootstrap/attendance dan retensi data harus disepakati. Pimpinan read-only untuk operasi bisnis, profil sendiri tetap boleh diedit.
- Dokumen dan relasi parent lintas program ditolak jika tidak konsisten. Rapat umum tetap diperbolehkan. Tidak ada upload Drive, QR publik, notifikasi, approval, ekspor, audit log penuh, sesuai PRD fase lanjutan.

## Verifikasi aktual pada lingkungan penyusunan
Node v22.16.0. `npm install` gagal EAI_AGAIN registry.npmjs.org. Tidak ada node_modules atau lockfile terverifikasi. `npm run check` berhasil, TypeScript transpile JSX tidak menemukan diagnosis sintaks, 6 pengujian independen (3 policy, 3 schema dengan node:sqlite) lulus. `npm run test:api` gagal memuat dependency; `npm run build` gagal karena Vite tidak terinstal. Unit Zod, HTTP, OAuth nyata, CI, browser, performance, security review, backup/restore nyata dan production hosting belum tervalidasi. Tidak menyatakan bebas bug. Lihat `docs/verification/` untuk output.

## Gate rilis
1. Instal Node 24 LTS dan npm pada komputer dengan registry. Jalankan npm install, review package-lock.json dan commit; berikutnya npm ci. Audit dependencies, review native build requirements. Jangan mengabaikan vulnerability tanpa review.
2. npm run check, npm test, npm run build, npm audit --audit-level=high. CI disediakan tetapi belum dijalankan. Perbaiki semua blocker sebelum UAT.
3. Staging HTTPS, database cadangan atau synthetic data. Uji seluruh acceptance criteria PRD, termasuk login/role, mutasi, OAuth (jika aktif), error, keyboard/mobile, backup/restore, dan beban operasional.
4. Stakeholder menyetujui matriks akses, target kinerja, zona waktu, data retention, PIC, dan branding. Siapkan domain, HTTPS, secret storage, akses file Drive, monitoring/alerting, backup terenkripsi, restore drill, kebijakan privasi dan keamanan. Go-live setelah bukti gate lengkap.
