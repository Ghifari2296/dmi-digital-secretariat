# Kontrak REST API — RC 1.1.0

Base `/api`. Semua endpoint bisnis memerlukan cookie `dmi_session` HttpOnly. Browser same-origin menggunakan `credentials: 'include'`. Mutasi JSON menggunakan `Content-Type: application/json`; origin browser harus cocok dengan `FRONTEND_ORIGINS`. Respons sukses `{ "data": ... }`; kegagalan `{ "error": { "code": "...", "message": "...", "details": [...] } }`. Detail opsional; 400 validasi, 401 belum autentikasi, 403 izin/origin, 404 tidak ditemukan, 409 konflik, 413 payload, 429 rate-limit, 500 internal. ID berupa string; tanggal YYYY-MM-DD, timestamp ISO 8601 dengan offset/zona; server menyimpan UTC. PATCH parsial, tidak menerima field tak dikenal. Jangan mengirim ID audit/creator dari client.

R = semua role aktif; W = Administrator, Staff, Supervisor; A = Administrator; P = publik. API sumber kebenaran: `server/app.js`, payload: `server/validation.js`. Tanda `?` = opsional; `null` = boleh kosong. Respons create umumnya 201, mutasi lain 200.

| Method dan endpoint | Izin | Payload/filter / hasil |
|---|---|---|
| GET /, /health | P | Info API; health query DB |
| GET /auth/providers | P | `{google:boolean}` |
| GET /auth/google/start | P | Redirect Google jika diaktifkan |
| GET /auth/google/callback | P | state/code; redirect UI |
| POST /auth/login | P | email, password; user + expires_at, cookie |
| POST /auth/logout | R | {} ; cabut sesi |
| GET /auth/me, /users/me | R | user profil sendiri |
| POST /auth/change-password | R | current_password, new_password; cabut semua sesi |
| PATCH /users/me | R | name?, email?, phone?, division? |
| GET /bootstrap | R | 9 koleksi bisnis, tidak termasuk hash/token |
| GET /roles | R | role list |
| GET /users | A | search?, role_id? |
| POST /users | A | name, email, password, role_id, phone?, division?, status? |
| PATCH /users/:userId | A | name?, email?, role_id?, phone?, division?, status? |
| POST /users/:userId/password | A | password; reset + cabut sesi |
| GET /programs | R | search?, status? |
| POST /programs | W | program_name, start_date, end_date, description?, status? |
| GET /programs/:programId | R | program, members, activities, meetings, documents |
| PATCH /programs/:programId | W | field program parsial |
| DELETE /programs/:programId | A | ditolak jika masih direferensikan |
| GET /programs/:programId/members | R | list anggota |
| POST /programs/:programId/members | W | user_id, member_role? |
| PATCH /programs/:programId/members/:memberId | W | member_role |
| DELETE /programs/:programId/members/:memberId | W | hapus relasi |
| GET /activities | R | search?, program_id?, status? |
| POST /activities | W | program_id, activity_name, start_datetime, end_datetime, description?, location?, status? |
| GET /activities/:activityId | R | activity, progress, documents |
| PATCH /activities/:activityId | W | field activity parsial |
| DELETE /activities/:activityId | A | progress cascade; dokumen restrict |
| GET /activities/:activityId/progress | R | histori |
| POST /activities/:activityId/progress | W | percentage 0–100, description? |
| GET /meetings | R | search?, program_id?, status? |
| POST /meetings | W | title, meeting_date, program_id? null, description?, location?, status? |
| GET /meetings/:meetingId | R | meeting, attendances, documents |
| PATCH /meetings/:meetingId | W | field meeting parsial |
| DELETE /meetings/:meetingId | A | attendance cascade; dokumen restrict |
| GET /meetings/:meetingId/attendances | R | peserta |
| POST /meetings/:meetingId/attendances | W | user_id? null, participant_name? (wajib untuk eksternal), phone?, institution?, position? |
| POST /meetings/:meetingId/attendances/:attendanceId/check-in | W | {} ; timestamp pertama tetap |
| GET /documents | R | search?, program_id?, activity_id?, meeting_id?, document_type? |
| POST /documents | W | document_name, document_type, drive_url, program_id? null, activity_id? null, meeting_id? null; min 1 konteks |
| PATCH /documents/:documentId | W | field document parsial, konteks akhir divalidasi |
| DELETE /documents/:documentId | W | hanya metadata, tidak menghapus file Drive |

### Enum dan aturan
- Program: Planned/Active/Completed/Cancelled. Kegiatan/rapat: Planned/Ongoing/Completed/Cancelled. Akun: Active/Inactive. Anggota: PIC/Member/Supervisor.
- Password baru minimal 12 karakter, maksimal 72 byte UTF-8. Akun lama tetap dapat login dengan kebijakan login lama; rotasi kredensial lama yang panjang.
- Drive hanya HTTPS host drive.google.com atau docs.google.com, tanpa userinfo dan port nonstandar.
- Dokumen dengan konteks kegiatan dan rapat harus konsisten bila keduanya memiliki program. Relasi umum tanpa program diizinkan sesuai PRD. Perpindahan parent divalidasi dalam transaksi.
- Semua timestamp pembuat/check-in berasal dari server. Password, OAuth token dan hash sesi tidak disajikan API.

### Contoh request
```http
POST /api/programs
Content-Type: application/json
Cookie: dmi_session=<cookie browser>

{"program_name":"Koordinasi Sekretariat","start_date":"2026-12-01","end_date":"2026-12-31","status":"Planned"}
```

```json
{"error":{"code":"VALIDATION_ERROR","message":"Data yang dikirim belum valid."}}
```
