# Operasional dan instalasi

## Lokal (Windows PowerShell)
Ekstrak ZIP ke direktori baru. Buka PowerShell pada direktori yang mengandung package.json. Gunakan Node.js 24 LTS, npm, akses registry. Pada kebutuhan compile native SQLite siapkan toolchain yang disyaratkan better-sqlite3.

```powershell
npm install
Copy-Item .env.example .env
npm run check
npm test
npm run build
```

Untuk database baru, buat Administrator pertama tanpa menulis password ke file .env atau command history:

```powershell
$env:BOOTSTRAP_ADMIN_NAME = Read-Host "Nama administrator"
$env:BOOTSTRAP_ADMIN_EMAIL = Read-Host "Email administrator"
$secure = Read-Host "Password unik (min 12 karakter, max 72 byte UTF-8)" -AsSecureString
$env:BOOTSTRAP_ADMIN_PASSWORD = [System.Net.NetworkCredential]::new('', $secure).Password
try { npm run create-admin } finally { Remove-Item Env:BOOTSTRAP_ADMIN_PASSWORD -ErrorAction SilentlyContinue; Remove-Item Env:BOOTSTRAP_ADMIN_EMAIL,Env:BOOTSTRAP_ADMIN_NAME -ErrorAction SilentlyContinue; Remove-Variable secure -ErrorAction SilentlyContinue }
npm run dev:all
```
Buka http://localhost:5173. Health http://127.0.0.1:4000/api/health. Tidak ada akun demo, registrasi publik, atau password default. Jika database sudah memiliki pengguna, jangan bootstrap ulang. Server startup menambahkan tabel OAuth dengan CREATE IF NOT EXISTS tanpa menghapus data bisnis lama. Lakukan backup sebelum migrasi dan verifikasi staging.

## OAuth opsional
Buat OAuth Client ID tipe Web application di Google Cloud, konfigurasi consent screen dan authorized redirect URI persis sama dengan `GOOGLE_REDIRECT_URI` (lokal `http://localhost:5173/api/auth/google/callback`, produksi `https://<domain>/api/auth/google/callback`). Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` hanya di environment server/secret manager. Jangan memakai prefix VITE_. Jika ketiganya tidak diisi, login password berfungsi dan tombol Google disembunyikan. Pending OAuth state ada di memori satu instance (5 menit, single-use); restart mengharuskan ulang login. PKCE S256, nonce, SDK signature verification dan pencocokan akun aktif digunakan. Uji login akun Google sah, email tidak cocok/nonaktif, nonce/state salah, replay dan pembatalan. Jangan log query callback atau token. Tidak ada Google Drive upload/scope Drive.

## Production staging
Build dengan NODE_ENV development untuk instalasi dependency dev dan `npm run build`. Kemudian atur NODE_ENV=production, API_HOST=127.0.0.1, API_PORT=4000, FRONTEND_ORIGINS=https://<domain>, DB_PATH ke disk persisten lokal (bukan network filesystem). Jalankan `npm start` di bawah service manager yang me-restart proses, menggunakan user OS non-root dengan izin baca/tulis database saja. Pasang reverse proxy TLS dan redirect HTTP ke HTTPS, overwrite forwarded headers; `TRUST_PROXY=loopback` hanya bila proxy satu host tepercaya. Jangan mengekspos port internal. Secure cookie hanya bekerja melalui HTTPS. Production menolak konfigurasi origin non-HTTPS. Gunakan satu instance; session rate limiter dan OAuth pending state bersifat in-memory. Terapkan juga rate limit di proxy, monitor latency/5xx/health/disk/backup, dan pastikan log tidak memuat kredensial/PII atau query OAuth. Backup dan secret disimpan terpisah dari public/dist.

## Backup dan restore
`npm run backup -- ./backups/dmi-stage.sqlite` menghasilkan snapshot konsisten melalui SQLite backup API, memeriksa integrity_check dan FK. Target harus baru. Jadwalkan via Task Scheduler/cron dengan nama bertimestamp, backup terenkripsi offsite, rotasi sesuai kebijakan DMI. Jangan hanya menyalin file SQLite aktif karena WAL. Untuk restore: stop server, simpan database saat ini beserta WAL/SHM, restore snapshot ke lokasi baru yang tidak memiliki WAL/SHM lama, ubah DB_PATH, cabut semua sesi (SQL `DELETE FROM sessions;` melalui administrator DB yang berwenang), start staging, verifikasi health, akun, jumlah data/relasi, jalankan acceptance test. Jangan overwrite database produksi sampai restore drill dan approval selesai. Snapshot memuat data sensitif, jangan dibagikan.

## Troubleshooting
- EAI_AGAIN: cek DNS dan akses npm registry; jangan bypass TLS. Tidak ada lockfile asli; buat setelah install sukses, audit, commit dan gunakan npm ci berikutnya.
- Port 4000/5173 bentrok: ubah API_PORT dan proxy vite.config.js bila perlu; sesuaikan FRONTEND_ORIGINS.
- Login cookie production gagal di HTTP: gunakan TLS; untuk lokal gunakan development, bukan menonaktifkan Secure di produksi.
- Error relasi: hapus/ubah metadata relasi terkait secara eksplisit sebelum menghapus/memindah parent.
- Google login gagal: periksa consent, exact redirect, email Workspace/Gmail yang cocok dengan akun aktif; jangan kirim secret ke support.


## Browser end-to-end tests
Pengujian browser menggunakan Playwright pada database khusus, bukan database operasional. Jalankan dari root project:

```powershell
$env:NODE_ENV = "development"
$env:DB_PATH = "./server/data/e2e.sqlite"
$env:BOOTSTRAP_ADMIN_NAME = "DMI E2E Admin"
$env:BOOTSTRAP_ADMIN_EMAIL = "admin.e2e@example.test"
$env:BOOTSTRAP_ADMIN_PASSWORD = "DMI-E2E-Only-Password-2026!"
npm run create-admin
Remove-Item Env:BOOTSTRAP_ADMIN_NAME,Env:BOOTSTRAP_ADMIN_EMAIL,Env:BOOTSTRAP_ADMIN_PASSWORD -ErrorAction SilentlyContinue
$env:E2E_ADMIN_EMAIL = "admin.e2e@example.test"
$env:E2E_ADMIN_PASSWORD = "DMI-E2E-Only-Password-2026!"
npm install --no-save --package-lock=false @playwright/test@1.57.0
npx playwright install chromium
npx playwright test
```

Database `server/data/e2e.sqlite` hanya berisi data sintetis. Jangan arahkan Playwright ke database produksi atau masukkan kredensial nyata ke konfigurasi pengujian. CI membuat akun dan database E2E baru pada setiap run.
