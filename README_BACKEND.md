# Backend dan API — DMI Digital Secretariat

API Express 5 menyediakan autentikasi server-side, role-based authorization, validasi Zod, database SQLite, dan endpoint untuk sembilan entitas bisnis ERD. Frontend menggunakan `/api/bootstrap` untuk membaca data dan endpoint REST untuk perubahan.

## Auth endpoints
- `POST /api/auth/login` — `{ email, password }`, menghasilkan cookie `dmi_session` HttpOnly.
- `GET /api/auth/me` — user dan role untuk sesi aktif.
- `POST /api/auth/logout` — mencabut sesi.
- `POST /api/auth/change-password` — verifikasi password saat ini, hash password baru, cabut sesi lama.
- `GET /api/bootstrap` — data terautentikasi untuk modul UI, tanpa password hash. Directory users untuk picker dibatasi ke data internal yang diperlukan.

## Core endpoints
- `GET /api/roles`, `GET/PATCH /api/users/me`, `GET/POST /api/users`, `PATCH /api/users/:userId`, `POST /api/users/:userId/password`
- `/api/programs`, `/api/programs/:programId`, `/api/programs/:programId/members`
- `/api/activities`, `/api/activities/:activityId`, `/api/activities/:activityId/progress`
- `/api/meetings`, `/api/meetings/:meetingId`, `/api/meetings/:meetingId/attendances`, check-in endpoint nested di bawah absensi
- `/api/documents` dan `/api/documents/:documentId`

## Security defaults
Cookie `HttpOnly`, `SameSite=Lax`, `Secure` di mode production. Password disimpan dalam bcrypt `password_hash`. Token sesi hanya disimpan sebagai hash. Endpoint perubahan memeriksa Origin, login diberi rate-limit, role diperiksa pada server, validasi input dilakukan sebelum query, respons error tidak mengirim stack trace, dan `helmet` memasang header keamanan.

## Runtime
Dev: `npm run dev:all`. Tes API: `npm run test:api`. Build frontend: `npm run build`. Single-origin after build: set `NODE_ENV=production` dan `npm start` (pakai HTTPS di depan server, jangan expose HTTP production tanpa TLS).

SQLite cocok untuk MVP satu instance dengan disk persisten. Pastikan backup, permission filesystem, retensi log, dan kebijakan role/akses ditetapkan sebelum memakai data resmi DMI.
