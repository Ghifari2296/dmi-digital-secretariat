# Checklist Rilis — DMI Digital Secretariat

## Validasi lokal di Windows
- [ ] Buka folder yang langsung berisi `package.json`; `npm run` menampilkan script `dev:all`, `test:api`, `build`, `check`.
- [ ] `npm install` selesai tanpa error. Bila npm melaporkan install-script terblokir, jalankan `npm install-scripts ls` di root project dan setujui hanya paket yang telah ditinjau.
- [ ] `.env` dibuat dari `.env.example`; jangan membagikan file `.env`.
- [ ] Administrator pertama dibuat satu kali menggunakan password unik 12–128 karakter.
- [ ] `npm run check` lulus.
- [ ] `npm run test:api` lulus.
- [ ] `npm run build` lulus.
- [ ] Jalankan `npm run dev:all`, lalu cek `http://127.0.0.1:4000/api/health` dan login dari `http://localhost:5173`.
- [ ] Uji login salah/benar, logout, sesi tidak valid, reset password, perubahan password, dan user nonaktif.
- [ ] Uji hak Administrator, Staff, Supervisor, Pimpinan dengan UI dan request langsung ke API.
- [ ] Uji program, anggota/PIC, kegiatan, histori progress, rapat umum, absensi internal/eksternal, dan metadata dokumen.
- [ ] Verifikasi perubahan tetap ada setelah refresh browser dan restart API.
- [ ] Simpan salinan backup DB di lokasi aman dan uji pemulihannya sebelum data nyata digunakan.

## Deployment produksi
- [ ] HTTPS/TLS dan origin domain yang tepat.
- [ ] `NODE_ENV=production`; `FRONTEND_ORIGINS` harus memuat origin resmi dengan skema dan port yang tepat.
- [ ] Database berada pada disk persisten dengan permission terbatas; rencana backup/restore sudah diuji.
- [ ] Tidak ada password, cookie, token, atau data sensitif di log.
- [ ] Kebijakan role disetujui resmi oleh DMI; kelola minimal dua Administrator aktif.
- [ ] Audit dependency dan uji keamanan aplikasi ditinjau sebelum rilis.
- [ ] QR/barcode publik, Google Drive API upload, SSO/email reset otomatis tidak dipasarkan sebagai fitur aktif sebelum implementasi dan pengujiannya tersedia.
