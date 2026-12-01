# Status historis source awal (bukan hasil verifikasi RC)

Lihat docs/RELEASE_NOTES.md untuk status terbaru.

# Status Implementasi — DMI Digital Secretariat

Terakhir diperbarui: 27 Oktober 2026.

## Arsitektur
- Frontend React 18 + Vite menggunakan REST API `/api/*` sebagai sumber data; data bisnis tidak lagi disimpan sebagai demo di `localStorage`.
- Backend Express 5 melayani API, validasi Zod, hashing password bcrypt, sesi server-side berbasis cookie HttpOnly, dan otorisasi berbasis role.
- SQLite menyimpan sembilan entitas bisnis sesuai ERD (`roles`, `users`, `programs`, `program_members`, `activities`, `activity_progress`, `meetings`, `attendances`, `documents`) serta tabel teknis `sessions`.
- Dalam mode produksi, Express dapat melayani frontend yang telah di-build dan API dari satu origin.

## Fitur terhubung ke API
- Login, pengecekan sesi, logout, perubahan password, dan pencabutan sesi.
- Administrator: pembuatan/pengelolaan akun, perubahan role/status, dan reset password.
- Program dan anggota/PIC; kegiatan dan histori progress; rapat (termasuk rapat umum tanpa program); absensi peserta internal/eksternal dan check-in; metadata dokumen dan tautan Google Drive.
- RBAC diperiksa di backend; menyembunyikan tombol di frontend bukan satu-satunya batas keamanan.

## Validasi yang telah dilakukan pada source
- `npm run check`: lulus untuk sintaks JavaScript backend, script bootstrap, dan tes API.
- JSX frontend ditranspile dengan TypeScript transpile utility: tidak ada diagnosis sintaks.
- Skema SQLite dan query bootstrap diuji menggunakan Python `sqlite3`.
- Tes integrasi `npm run test:api` dan build production `npm run build` belum dapat dijalankan di lingkungan pengemasan karena registry npm tidak dapat diakses dan instalasi dependency timeout. Karena itu kedua tes tersebut harus dijalankan pada komputer target sebelum dianggap lulus.

## Batasan yang harus dinyatakan secara transparan
- Paket telah diintegrasikan untuk pengujian lokal, tetapi belum disertifikasi siap produksi oleh pengujian runtime, pentest, atau deployment nyata.
- Kebijakan role Administrator/Staff/Supervisor/Pimpinan adalah default MVP dan harus disetujui DMI.
- Penyimpanan file langsung dan integrasi unggah Google Drive API belum dibuat. Aplikasi menyimpan metadata dan tautan Drive.
- QR/barcode scanner publik dengan token check-in belum diimplementasikan; check-in tersedia melalui UI untuk pengguna yang sudah login.
- Deployment produksi masih memerlukan domain, HTTPS/TLS, konfigurasi `FRONTEND_ORIGINS`, lokasi database persisten, backup teruji, pemantauan, dan review dependency/security.
