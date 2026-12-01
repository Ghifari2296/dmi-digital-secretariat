import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { rateLimit } from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { HttpError, parse, loginSchema, createUserSchema, updateUserSchema, updateOwnProfileSchema,
  changePasswordSchema, createProgramSchema, updateProgramSchema, createMemberSchema, createActivitySchema,
  updateActivitySchema, progressSchema, createMeetingSchema, updateMeetingSchema, createAttendanceSchema,
  createDocumentSchema, updateDocumentSchema, updateMemberSchema, idParam } from './validation.js';
import { openDatabase, cleanExpiredSessions, getBcryptRounds } from './db.js';
import { mountGoogleAuth, oauthConfig } from './oauth.js';
import { allowedDriveUrl, validNewPassword } from './security.js';

const COOKIE_NAME = 'dmi_session';
const SESSION_HOURS = Math.min(Math.max(Number(process.env.SESSION_HOURS) || 8, 1), 72);
const COOKIE_MAX_AGE = SESSION_HOURS * 60 * 60 * 1000;
const WRITERS = ['Administrator', 'Staff', 'Supervisor'];
const ADMINS = ['Administrator'];

const nowIso = () => new Date().toISOString();
const newId = () => randomUUID();
const hashToken = token => createHash('sha256').update(token).digest('hex');
const isUniqueConstraint = error => String(error?.code || '').includes('SQLITE_CONSTRAINT_UNIQUE') || String(error?.message || '').includes('UNIQUE constraint failed');
const isForeignKeyConstraint = error => String(error?.code || '').includes('SQLITE_CONSTRAINT_FOREIGNKEY') || String(error?.message || '').includes('FOREIGN KEY constraint failed');
const isAnyConstraint = error => String(error?.code || '').includes('SQLITE_CONSTRAINT');

function fail(status, code, message, details) { throw new HttpError(status, code, message, details); }
function requireRow(row, entity = 'Data') {
  if (!row) fail(404, 'NOT_FOUND', `${entity} tidak ditemukan.`);
  return row;
}
function getById(db, table, id, primaryKey) {
  // table and primaryKey are selected only from constants at call sites, never from user input.
  return db.prepare(`SELECT * FROM ${table} WHERE ${primaryKey} = ?`).get(id);
}
function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.auth) return next(new HttpError(401, 'UNAUTHENTICATED', 'Silakan login terlebih dahulu.'));
    if (!roles.includes(req.auth.role_name)) return next(new HttpError(403, 'FORBIDDEN', 'Role akun tidak memiliki izin untuk aksi ini.'));
    next();
  };
}
function publicUser(row) {
  if (!row) return null;
  return {
    user_id: row.user_id,
    role_id: row.role_id,
    role_name: row.role_name,
    name: row.name,
    email: row.email,
    phone: row.phone,
    division: row.division,
    status: row.status,
    created_at: row.created_at,
  };
}
function getUserById(db, userId) {
  return db.prepare(`SELECT u.user_id, u.role_id, r.role_name, u.name, u.email, u.phone, u.division,
      u.status, u.created_at, u.password_hash
    FROM users u JOIN roles r ON r.role_id = u.role_id WHERE u.user_id = ?`).get(userId);
}
function getPublicUser(db, userId) { return publicUser(getUserById(db, userId)); }
function cookieOptions() {
  return { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: COOKIE_MAX_AGE };
}
function clearSessionCookie(res) {
  res.clearCookie(COOKIE_NAME, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/' });
}
function ensureExists(db, table, id, pk, label) { return requireRow(getById(db, table, id, pk), label); }
function ensureDocumentReferences(db, values) {
  const programId = values.program_id || null;
  const activityId = values.activity_id || null;
  const meetingId = values.meeting_id || null;
  if (!programId && !activityId && !meetingId) fail(400, 'DOCUMENT_CONTEXT_REQUIRED', 'Dokumen harus terkait dengan program, kegiatan, atau rapat.');
  if (programId) ensureExists(db, 'programs', programId, 'program_id', 'Program');
  let effectiveProgram = programId;
  if (activityId) {
    const activity = requireRow(db.prepare('SELECT activity_id, program_id FROM activities WHERE activity_id = ?').get(activityId), 'Kegiatan');
    if (programId && activity.program_id !== programId) fail(400, 'RELATION_MISMATCH', 'Program dokumen tidak cocok dengan program kegiatan yang dipilih.');
    effectiveProgram ||= activity.program_id;
  }
  if (meetingId) {
    const meeting = requireRow(db.prepare('SELECT meeting_id, program_id FROM meetings WHERE meeting_id = ?').get(meetingId), 'Rapat');
    if (effectiveProgram && meeting.program_id && meeting.program_id !== effectiveProgram) fail(400, 'RELATION_MISMATCH', 'Program dokumen tidak cocok dengan program rapat yang dipilih.');
  }
}
function ensureActivityExists(db, activityId) {
  return requireRow(db.prepare(`SELECT a.*, p.program_name FROM activities a JOIN programs p ON p.program_id = a.program_id WHERE a.activity_id = ?`).get(activityId), 'Kegiatan');
}
function ensureMeetingExists(db, meetingId) {
  return requireRow(db.prepare(`SELECT m.*, p.program_name FROM meetings m LEFT JOIN programs p ON p.program_id = m.program_id WHERE m.meeting_id = ?`).get(meetingId), 'Rapat');
}
function updateByAllowlist(db, { table, pk, id, values, allowed, extra = {} }) {
  const keys = Object.keys(values).filter(key => allowed.includes(key));
  if (keys.length === 0 && Object.keys(extra).length === 0) fail(400, 'EMPTY_UPDATE', 'Tidak ada field yang dapat diperbarui.');
  const sets = [...keys.map(key => `${key} = @${key}`), ...Object.keys(extra).map(key => `${key} = @${key}`)];
  db.prepare(`UPDATE ${table} SET ${sets.join(', ')} WHERE ${pk} = @__id`).run({ ...values, ...extra, __id: id });
}
function buildFilters(query, filters) {
  const clauses = [];
  const values = {};
  for (const [queryKey, column, paramKey] of filters) {
    const raw = query[queryKey];
    if (typeof raw !== 'string' || !raw.trim()) continue;
    const value = raw.trim();
    if (queryKey === 'search') {
      clauses.push(`(${column.map(col => `LOWER(COALESCE(${col}, '')) LIKE @${paramKey}`).join(' OR ')})`);
      values[paramKey] = `%${value.toLowerCase()}%`;
    } else {
      clauses.push(`${column} = @${paramKey}`);
      values[paramKey] = value;
    }
  }
  return { where: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '', values };
}

export function createApp({ db: injectedDb, dbPath, allowedOrigins } = {}) {
  const db = injectedDb || openDatabase(dbPath);
  const app = express();
  if (process.env.NODE_ENV === 'production' && !(allowedOrigins || process.env.FRONTEND_ORIGINS)) throw new Error('FRONTEND_ORIGINS wajib di production.');
  const origins = new Set((allowedOrigins || process.env.FRONTEND_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',').map(value => value.trim()).filter(Boolean));

  if (process.env.NODE_ENV === 'production' && (![...origins].length || [...origins].some(value => { try { const url = new URL(value); return url.protocol !== 'https:' || url.origin !== value; } catch { return true; } }))) throw new Error('FRONTEND_ORIGINS production harus berupa origin HTTPS tanpa path.');
  if (process.env.TRUST_PROXY === 'loopback') app.set('trust proxy', 'loopback');
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin(origin, callback) { callback(null, !origin || origins.has(origin)); }, credentials: true, methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'], allowedHeaders: ['Content-Type', 'X-Requested-With'] }));
  app.use((req, _res, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && ((req.get('origin') && !origins.has(req.get('origin'))) || req.get('sec-fetch-site') === 'cross-site')) {
      return next(new HttpError(403, 'ORIGIN_NOT_ALLOWED', 'Origin tidak diizinkan melakukan perubahan data.'));
    }
    next();
  });
  app.use(express.json({ limit: '100kb', strict: true }));
  app.use(cookieParser());

  const dummyPasswordHash = bcrypt.hashSync('DMI-invalid-auth-timing-equalizer-only', getBcryptRounds());

  const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false,
    message: { error: { code: 'LOGIN_RATE_LIMITED', message: 'Terlalu banyak percobaan login. Silakan coba kembali beberapa saat lagi.' } } });

  const authRequired = (req, _res, next) => {
    try {
      const token = req.cookies?.[COOKIE_NAME];
      if (typeof token !== 'string' || !token || token.length > 256) return next(new HttpError(401, 'UNAUTHENTICATED', 'Silakan login terlebih dahulu.'));
      const currentTime = nowIso();
      const session = db.prepare(`SELECT s.session_id, s.user_id, s.expires_at, u.status
        FROM sessions s JOIN users u ON u.user_id = s.user_id
        WHERE s.token_hash = ? AND s.expires_at > ?`).get(hashToken(token), currentTime);
      if (!session || session.status !== 'Active') {
        clearSessionCookie(_res);
        return next(new HttpError(401, 'UNAUTHENTICATED', 'Sesi tidak valid atau sudah berakhir. Silakan login kembali.'));
      }
      const user = getUserById(db, session.user_id);
      if (!user || user.status !== 'Active') {
        db.prepare('DELETE FROM sessions WHERE session_id = ?').run(session.session_id);
        clearSessionCookie(_res);
        return next(new HttpError(401, 'UNAUTHENTICATED', 'Akun tidak aktif. Hubungi administrator.'));
      }
      req.auth = { ...publicUser(user), password_hash: user.password_hash, session_id: session.session_id };
      next();
    } catch (error) { next(error); }
  };
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    req.db = db;
    next();
  });

  app.get('/api/health', (_req, res, next) => { try { db.prepare('SELECT 1 AS ok').get(); res.json({ data: { status: 'ok', database: 'ok', service: 'dmi-digital-secretariat-api', time: nowIso() } }); } catch (error) { next(error); } });
  app.get('/api', (_req, res) => res.json({ data: { name: 'DMI Digital Secretariat API', version: '1.1.0-rc.1', health: '/api/health' } }));

  function createSession(req, res, userId) {
      cleanExpiredSessions(db);
      const rawToken = randomBytes(32).toString('base64url');
      const expiresAt = new Date(Date.now() + COOKIE_MAX_AGE).toISOString();
      db.prepare(`INSERT INTO sessions (session_id, token_hash, user_id, expires_at, created_at, ip_address, user_agent)
        VALUES (?, ?, ?, ?, ?, ?, ?)`)
        .run(newId(), hashToken(rawToken), userId, expiresAt, nowIso(), String(req.ip || '').slice(0, 100), String(req.get('user-agent') || '').slice(0, 500));
      res.cookie(COOKIE_NAME, rawToken, cookieOptions());
      return expiresAt;
  }
  mountGoogleAuth(app, { db, createSession, limiter: loginLimiter, config: oauthConfig() });

  // Authentication. The browser only receives an opaque HttpOnly cookie; the database stores its SHA-256 hash.
  app.post('/api/auth/login', loginLimiter, async (req, res, next) => {
    try {
      const body = parse(loginSchema, req.body || {});
      const user = db.prepare(`SELECT u.*, r.role_name FROM users u JOIN roles r ON r.role_id = u.role_id WHERE u.email = ? COLLATE NOCASE`).get(body.email);
      const passwordMatches = await bcrypt.compare(body.password, user?.password_hash || dummyPasswordHash);
      if (!user || !passwordMatches || user.status !== 'Active' || getUserById(db, user.user_id)?.password_hash !== user.password_hash || getUserById(db, user.user_id)?.status !== 'Active') fail(401, 'INVALID_CREDENTIALS', 'Email/password salah atau akun tidak aktif.');
      const expiresAt = createSession(req, res, user.user_id);
      res.json({ data: { user: getPublicUser(db, user.user_id), expires_at: expiresAt } });
    } catch (error) { next(error); }
  });

  app.post('/api/auth/logout', authRequired, (req, res, next) => {
    try {
      db.prepare('DELETE FROM sessions WHERE session_id = ?').run(req.auth.session_id);
      clearSessionCookie(res);
      res.json({ data: { message: 'Logout berhasil.' } });
    } catch (error) { next(error); }
  });

  app.get('/api/auth/me', authRequired, (req, res) => res.json({ data: { user: getPublicUser(db, req.auth.user_id) } }));

  // One authenticated read endpoint keeps the frontend in sync with the database without browser-local demo seeds.
  // Directory data is intentionally limited to fields needed by internal pickers; detailed user administration remains admin-only.
  app.get('/api/bootstrap', authRequired, (req, res) => {
    const roles = db.prepare('SELECT role_id, role_name FROM roles ORDER BY role_name').all();
    const users = db.prepare(`SELECT u.user_id, u.role_id, r.role_name, u.name, u.division, u.status, u.created_at
      FROM users u JOIN roles r ON r.role_id = u.role_id ORDER BY u.name`).all();
    const programs = db.prepare(`SELECT p.*, u.name AS creator_name,
      (SELECT COUNT(*) FROM program_members pm WHERE pm.program_id = p.program_id) AS member_count,
      (SELECT COUNT(*) FROM activities a WHERE a.program_id = p.program_id) AS activity_count,
      (SELECT COUNT(*) FROM meetings m WHERE m.program_id = p.program_id) AS meeting_count
      FROM programs p JOIN users u ON u.user_id = p.created_by ORDER BY p.updated_at DESC`).all();
    const program_members = db.prepare(`SELECT pm.*, u.name AS user_name, u.email, u.division, r.role_name AS system_role
      FROM program_members pm JOIN users u ON u.user_id = pm.user_id JOIN roles r ON r.role_id = u.role_id
      ORDER BY CASE pm.member_role WHEN 'PIC' THEN 0 WHEN 'Supervisor' THEN 1 ELSE 2 END, u.name`).all();
    const activities = db.prepare(`SELECT a.*, p.program_name, u.name AS creator_name,
      (SELECT percentage FROM activity_progress ap WHERE ap.activity_id = a.activity_id ORDER BY ap.updated_at DESC LIMIT 1) AS latest_progress
      FROM activities a JOIN programs p ON p.program_id = a.program_id JOIN users u ON u.user_id = a.created_by
      ORDER BY a.start_datetime DESC`).all();
    const activity_progress = db.prepare(`SELECT ap.*, u.name AS updater_name FROM activity_progress ap
      JOIN users u ON u.user_id = ap.updated_by ORDER BY ap.updated_at DESC`).all();
    const meetings = db.prepare(`SELECT m.*, p.program_name, u.name AS organizer_name,
      (SELECT COUNT(*) FROM attendances at WHERE at.meeting_id = m.meeting_id) AS participant_count,
      (SELECT COUNT(*) FROM attendances at WHERE at.meeting_id = m.meeting_id AND at.check_in IS NOT NULL) AS checked_in_count
      FROM meetings m LEFT JOIN programs p ON p.program_id = m.program_id JOIN users u ON u.user_id = m.organizer_id
      ORDER BY m.meeting_date DESC`).all();
    const attendances = db.prepare(`SELECT a.*, u.name AS linked_user_name FROM attendances a
      LEFT JOIN users u ON u.user_id = a.user_id ORDER BY a.check_in DESC, a.participant_name`).all();
    const documents = db.prepare(`SELECT d.*, u.name AS uploader_name, p.program_name, a.activity_name, m.title AS meeting_title
      FROM documents d JOIN users u ON u.user_id = d.uploaded_by
      LEFT JOIN programs p ON p.program_id = d.program_id
      LEFT JOIN activities a ON a.activity_id = d.activity_id
      LEFT JOIN meetings m ON m.meeting_id = d.meeting_id
      ORDER BY d.uploaded_at DESC`).all();
    res.json({ data: { roles, users, programs, program_members, activities, activity_progress, meetings, attendances, documents } });
  });

  app.post('/api/auth/change-password', authRequired, async (req, res, next) => {
    try {
      const body = parse(changePasswordSchema, req.body || {});
      const user = getUserById(db, req.auth.user_id);
      if (!await bcrypt.compare(body.current_password, user.password_hash)) fail(400, 'CURRENT_PASSWORD_INCORRECT', 'Password saat ini tidak sesuai.');
      const passwordHash = await bcrypt.hash(body.new_password, getBcryptRounds());
      const timestamp = nowIso();
      db.transaction(() => {
        if (getUserById(db, user.user_id)?.password_hash !== user.password_hash || getUserById(db, user.user_id)?.status !== 'Active') fail(409, 'CREDENTIAL_CHANGED', 'Kredensial telah berubah. Login ulang.');
        db.prepare('UPDATE users SET password_hash = ? WHERE user_id = ?').run(passwordHash, user.user_id);
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.user_id);
      })();
      clearSessionCookie(res);
      res.json({ data: { message: 'Password berhasil diubah. Login kembali untuk melanjutkan.', changed_at: timestamp } });
    } catch (error) { next(error); }
  });

  // Roles and user administration.
  app.get('/api/roles', authRequired, (_req, res) => {
    const rows = db.prepare('SELECT role_id, role_name FROM roles ORDER BY role_name').all();
    res.json({ data: rows });
  });

  app.get('/api/users/me', authRequired, (req, res) => res.json({ data: { user: getPublicUser(db, req.auth.user_id) } }));
  app.patch('/api/users/me', authRequired, (req, res, next) => {
    try {
      const body = parse(updateOwnProfileSchema, req.body || {});
      if (body.email) {
        const duplicate = db.prepare('SELECT user_id FROM users WHERE email = ? COLLATE NOCASE AND user_id <> ?').get(body.email, req.auth.user_id);
        if (duplicate) fail(409, 'EMAIL_ALREADY_USED', 'Email sudah digunakan akun lain.');
      }
      updateByAllowlist(db, { table: 'users', pk: 'user_id', id: req.auth.user_id, values: body,
        allowed: ['name', 'email', 'phone', 'division'] });
      res.json({ data: { user: getPublicUser(db, req.auth.user_id) } });
    } catch (error) { next(error); }
  });

  app.get('/api/users', authRequired, requireRole(...ADMINS), (req, res) => {
    const q = String(req.query.search || '').trim().slice(0, 150).toLowerCase();
    const roleId = typeof req.query.role_id === 'string' ? req.query.role_id.slice(0, 100) : '';
    let sql = `SELECT u.user_id, u.role_id, r.role_name, u.name, u.email, u.phone, u.division, u.status, u.created_at
      FROM users u JOIN roles r ON r.role_id = u.role_id`;
    const clauses = []; const params = {};
    if (q) { clauses.push("(LOWER(u.name) LIKE @q OR LOWER(u.email) LIKE @q OR LOWER(u.division) LIKE @q)"); params.q = `%${q}%`; }
    if (roleId) { clauses.push('u.role_id = @roleId'); params.roleId = roleId; }
    if (clauses.length) sql += ` WHERE ${clauses.join(' AND ')}`;
    sql += ' ORDER BY u.created_at DESC';
    res.json({ data: db.prepare(sql).all(params).map(publicUser) });
  });

  app.post('/api/users', authRequired, requireRole(...ADMINS), async (req, res, next) => {
    try {
      const body = parse(createUserSchema, req.body || {});
      ensureExists(db, 'roles', body.role_id, 'role_id', 'Role');
      const duplicate = db.prepare('SELECT user_id FROM users WHERE email = ? COLLATE NOCASE').get(body.email);
      if (duplicate) fail(409, 'EMAIL_ALREADY_USED', 'Email sudah digunakan akun lain.');
      const passwordHash = await bcrypt.hash(body.password, getBcryptRounds());
      const userId = newId();
      db.prepare(`INSERT INTO users (user_id, role_id, name, email, phone, password_hash, division, status, created_at)
        VALUES (@user_id, @role_id, @name, @email, @phone, @password_hash, @division, @status, @created_at)`)
        .run({ user_id: userId, role_id: body.role_id, name: body.name, email: body.email, phone: body.phone,
          password_hash: passwordHash, division: body.division, status: body.status, created_at: nowIso() });
      res.status(201).json({ data: { user: getPublicUser(db, userId) } });
    } catch (error) { next(error); }
  });

  app.patch('/api/users/:userId', authRequired, requireRole(...ADMINS), (req, res, next) => {
    try {
      const userId = parse(idParam, req.params.userId);
      requireRow(getUserById(db, userId), 'Pengguna');
      const body = parse(updateUserSchema, req.body || {});
      if (body.role_id) ensureExists(db, 'roles', body.role_id, 'role_id', 'Role');
      if (body.email) {
        const duplicate = db.prepare('SELECT user_id FROM users WHERE email = ? COLLATE NOCASE AND user_id <> ?').get(body.email, userId);
        if (duplicate) fail(409, 'EMAIL_ALREADY_USED', 'Email sudah digunakan akun lain.');
      }
      if (userId === req.auth.user_id && body.status === 'Inactive') fail(400, 'CANNOT_DISABLE_SELF', 'Administrator tidak dapat menonaktifkan akun yang sedang digunakan.');
      if (userId === req.auth.user_id && body.role_id && body.role_id !== req.auth.role_id) fail(400, 'CANNOT_CHANGE_OWN_ROLE', 'Role akun sendiri tidak dapat diubah dari sesi ini.');
      const targetBeforeUpdate = getUserById(db, userId);
      const demotingOrDisablingAdmin = targetBeforeUpdate.role_name === 'Administrator' && targetBeforeUpdate.status === 'Active' &&
        ((body.status === 'Inactive') || (body.role_id && body.role_id !== targetBeforeUpdate.role_id));
      if (demotingOrDisablingAdmin) {
        const activeAdminCount = db.prepare(`SELECT COUNT(*) AS count FROM users u JOIN roles r ON r.role_id = u.role_id WHERE r.role_name = 'Administrator' AND u.status = 'Active'`).get().count;
        if (activeAdminCount <= 1) fail(409, 'LAST_ACTIVE_ADMIN', 'Akun Administrator aktif terakhir tidak boleh dinonaktifkan atau diturunkan role-nya.');
      }
      updateByAllowlist(db, { table: 'users', pk: 'user_id', id: userId, values: body,
        allowed: ['name', 'email', 'role_id', 'phone', 'division', 'status'] });
      if (body.status === 'Inactive') db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
      res.json({ data: { user: getPublicUser(db, userId) } });
    } catch (error) { next(error); }
  });

  app.post('/api/users/:userId/password', authRequired, requireRole(...ADMINS), async (req, res, next) => {
    try {
      const userId = parse(idParam, req.params.userId);
      ensureExists(db, 'users', userId, 'user_id', 'Pengguna');
      const password = req.body?.password;
      if (!validNewPassword(password)) fail(400, 'VALIDATION_ERROR', 'Password harus minimal 12 karakter dan maksimal 72 byte UTF-8.');
      const passwordHash = await bcrypt.hash(password, getBcryptRounds());
      db.transaction(() => {
        db.prepare('UPDATE users SET password_hash = ? WHERE user_id = ?').run(passwordHash, userId);
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
      })();
      res.json({ data: { message: 'Password pengguna berhasil direset; seluruh sesi sebelumnya dicabut.' } });
    } catch (error) { next(error); }
  });

  // Programs are the central business entity in the ERD.
  app.get('/api/programs', authRequired, (req, res) => {
    const filters = buildFilters(req.query, [
      ['search', ['p.program_name', 'p.description'], 'searchValue'],
      ['status', 'p.status', 'statusValue'],
    ]);
    const rows = db.prepare(`SELECT p.*, u.name AS creator_name,
        (SELECT COUNT(*) FROM program_members pm WHERE pm.program_id = p.program_id) AS member_count,
        (SELECT COUNT(*) FROM activities a WHERE a.program_id = p.program_id) AS activity_count,
        (SELECT COUNT(*) FROM meetings m WHERE m.program_id = p.program_id) AS meeting_count
      FROM programs p JOIN users u ON u.user_id = p.created_by ${filters.where} ORDER BY p.updated_at DESC`)
      .all(filters.values);
    res.json({ data: rows });
  });

  app.post('/api/programs', authRequired, requireRole(...WRITERS), (req, res, next) => {
    try {
      const body = parse(createProgramSchema, req.body || {});
      const timestamp = nowIso(); const programId = newId();
      db.prepare(`INSERT INTO programs (program_id, program_name, description, start_date, end_date, status, created_by, created_at, updated_at)
        VALUES (@program_id, @program_name, @description, @start_date, @end_date, @status, @created_by, @created_at, @updated_at)`)
        .run({ ...body, program_id: programId, created_by: req.auth.user_id, created_at: timestamp, updated_at: timestamp });
      res.status(201).json({ data: { program: getById(db, 'programs', programId, 'program_id') } });
    } catch (error) { next(error); }
  });

  app.get('/api/programs/:programId', authRequired, (req, res, next) => {
    try {
      const programId = parse(idParam, req.params.programId);
      const program = requireRow(db.prepare(`SELECT p.*, u.name AS creator_name FROM programs p JOIN users u ON u.user_id = p.created_by WHERE p.program_id = ?`).get(programId), 'Program');
      const members = db.prepare(`SELECT pm.*, u.name AS user_name, u.email, u.division, r.role_name AS system_role
        FROM program_members pm JOIN users u ON u.user_id = pm.user_id JOIN roles r ON r.role_id = u.role_id
        WHERE pm.program_id = ? ORDER BY CASE pm.member_role WHEN 'PIC' THEN 0 WHEN 'Supervisor' THEN 1 ELSE 2 END, u.name`).all(programId);
      const activities = db.prepare(`SELECT a.*, (SELECT percentage FROM activity_progress ap WHERE ap.activity_id = a.activity_id ORDER BY ap.updated_at DESC LIMIT 1) AS latest_progress
        FROM activities a WHERE a.program_id = ? ORDER BY a.start_datetime`).all(programId);
      const meetings = db.prepare(`SELECT m.*, u.name AS organizer_name FROM meetings m JOIN users u ON u.user_id = m.organizer_id
        WHERE m.program_id = ? ORDER BY m.meeting_date DESC`).all(programId);
      const documents = db.prepare('SELECT d.*, u.name AS uploader_name FROM documents d JOIN users u ON u.user_id = d.uploaded_by WHERE d.program_id = ? ORDER BY d.uploaded_at DESC').all(programId);
      res.json({ data: { program, members, activities, meetings, documents } });
    } catch (error) { next(error); }
  });

  app.patch('/api/programs/:programId', authRequired, requireRole(...WRITERS), (req, res, next) => {
    try {
      const programId = parse(idParam, req.params.programId);
      const current = requireRow(getById(db, 'programs', programId, 'program_id'), 'Program');
      const body = parse(updateProgramSchema, req.body || {});
      const startDate = body.start_date ?? current.start_date;
      const endDate = body.end_date ?? current.end_date;
      if (endDate < startDate) fail(400, 'DATE_RANGE_INVALID', 'Tanggal selesai tidak boleh sebelum tanggal mulai.');
      updateByAllowlist(db, { table: 'programs', pk: 'program_id', id: programId, values: body,
        allowed: ['program_name', 'description', 'start_date', 'end_date', 'status'], extra: { updated_at: nowIso() } });
      res.json({ data: { program: getById(db, 'programs', programId, 'program_id') } });
    } catch (error) { next(error); }
  });

  app.delete('/api/programs/:programId', authRequired, requireRole(...ADMINS), (req, res, next) => {
    try {
      const programId = parse(idParam, req.params.programId);
      ensureExists(db, 'programs', programId, 'program_id', 'Program');
      db.prepare('DELETE FROM programs WHERE program_id = ?').run(programId);
      res.json({ data: { message: 'Program berhasil dihapus.' } });
    } catch (error) { next(error); }
  });

  app.get('/api/programs/:programId/members', authRequired, (req, res, next) => {
    try {
      const programId = parse(idParam, req.params.programId);
      ensureExists(db, 'programs', programId, 'program_id', 'Program');
      const data = db.prepare(`SELECT pm.*, u.name AS user_name, u.email, u.division, r.role_name AS system_role
        FROM program_members pm JOIN users u ON u.user_id = pm.user_id JOIN roles r ON r.role_id = u.role_id
        WHERE pm.program_id = ? ORDER BY u.name`).all(programId);
      res.json({ data });
    } catch (error) { next(error); }
  });

  app.post('/api/programs/:programId/members', authRequired, requireRole(...WRITERS), (req, res, next) => {
    try {
      const programId = parse(idParam, req.params.programId);
      ensureExists(db, 'programs', programId, 'program_id', 'Program');
      const body = parse(createMemberSchema, req.body || {});
      const user = requireRow(db.prepare('SELECT user_id, status FROM users WHERE user_id = ?').get(body.user_id), 'Pengguna');
      if (user.status !== 'Active') fail(400, 'USER_INACTIVE', 'Pengguna nonaktif tidak dapat ditambahkan sebagai anggota.');
      if (db.prepare('SELECT 1 FROM program_members WHERE program_id = ? AND user_id = ?').get(programId, body.user_id)) fail(409, 'MEMBER_ALREADY_EXISTS', 'Pengguna sudah menjadi anggota program ini.');
      const memberId = newId();
      db.prepare('INSERT INTO program_members (program_member_id, program_id, user_id, member_role, joined_at) VALUES (?, ?, ?, ?, ?)')
        .run(memberId, programId, body.user_id, body.member_role, nowIso());
      res.status(201).json({ data: db.prepare(`SELECT pm.*, u.name AS user_name, u.email FROM program_members pm JOIN users u ON u.user_id = pm.user_id WHERE pm.program_member_id = ?`).get(memberId) });
    } catch (error) { next(error); }
  });

  app.patch('/api/programs/:programId/members/:memberId', authRequired, requireRole(...WRITERS), (req, res, next) => {
    try {
      const programId = parse(idParam, req.params.programId); const memberId = parse(idParam, req.params.memberId);
      requireRow(db.prepare('SELECT * FROM program_members WHERE program_member_id = ? AND program_id = ?').get(memberId, programId), 'Anggota program');
      const body = parse(updateMemberSchema, req.body || {});
      updateByAllowlist(db, { table: 'program_members', pk: 'program_member_id', id: memberId, values: body, allowed: ['member_role'] });
      res.json({ data: db.prepare('SELECT * FROM program_members WHERE program_member_id = ?').get(memberId) });
    } catch (error) { next(error); }
  });

  app.delete('/api/programs/:programId/members/:memberId', authRequired, requireRole(...WRITERS), (req, res, next) => {
    try {
      const programId = parse(idParam, req.params.programId); const memberId = parse(idParam, req.params.memberId);
      requireRow(db.prepare('SELECT * FROM program_members WHERE program_member_id = ? AND program_id = ?').get(memberId, programId), 'Anggota program');
      db.prepare('DELETE FROM program_members WHERE program_member_id = ?').run(memberId);
      res.json({ data: { message: 'Anggota program berhasil dihapus.' } });
    } catch (error) { next(error); }
  });

  // Activities and append-only activity progress history.
  app.get('/api/activities', authRequired, (req, res) => {
    const filters = buildFilters(req.query, [
      ['program_id', 'a.program_id', 'programId'],
      ['status', 'a.status', 'statusValue'],
      ['search', ['a.activity_name', 'a.description', 'a.location'], 'searchValue'],
    ]);
    const data = db.prepare(`SELECT a.*, p.program_name, u.name AS creator_name,
      (SELECT percentage FROM activity_progress ap WHERE ap.activity_id = a.activity_id ORDER BY ap.updated_at DESC LIMIT 1) AS latest_progress
      FROM activities a JOIN programs p ON p.program_id = a.program_id JOIN users u ON u.user_id = a.created_by
      ${filters.where} ORDER BY a.start_datetime DESC`).all(filters.values);
    res.json({ data });
  });

  app.post('/api/activities', authRequired, requireRole(...WRITERS), (req, res, next) => {
    try {
      const body = parse(createActivitySchema, req.body || {});
      ensureExists(db, 'programs', body.program_id, 'program_id', 'Program');
      const activityId = newId();
      db.prepare(`INSERT INTO activities (activity_id, program_id, activity_name, description, location, start_datetime, end_datetime, status, created_by)
        VALUES (@activity_id, @program_id, @activity_name, @description, @location, @start_datetime, @end_datetime, @status, @created_by)`)
        .run({ ...body, activity_id: activityId, created_by: req.auth.user_id });
      res.status(201).json({ data: { activity: ensureActivityExists(db, activityId) } });
    } catch (error) { next(error); }
  });

  app.get('/api/activities/:activityId', authRequired, (req, res, next) => {
    try {
      const activityId = parse(idParam, req.params.activityId);
      const activity = requireRow(db.prepare(`SELECT a.*, p.program_name, u.name AS creator_name FROM activities a JOIN programs p ON p.program_id = a.program_id JOIN users u ON u.user_id = a.created_by WHERE a.activity_id = ?`).get(activityId), 'Kegiatan');
      const progress = db.prepare(`SELECT ap.*, u.name AS updater_name FROM activity_progress ap JOIN users u ON u.user_id = ap.updated_by WHERE ap.activity_id = ? ORDER BY ap.updated_at DESC`).all(activityId);
      const documents = db.prepare('SELECT * FROM documents WHERE activity_id = ? ORDER BY uploaded_at DESC').all(activityId);
      res.json({ data: { activity, progress, documents } });
    } catch (error) { next(error); }
  });

  app.patch('/api/activities/:activityId', authRequired, requireRole(...WRITERS), (req, res, next) => {
    try {
      const activityId = parse(idParam, req.params.activityId); const current = ensureActivityExists(db, activityId);
      const body = parse(updateActivitySchema, req.body || {});
      const programId = body.program_id ?? current.program_id;
      const start = body.start_datetime ?? current.start_datetime; const end = body.end_datetime ?? current.end_datetime;
      if (Date.parse(end) < Date.parse(start)) fail(400, 'DATE_RANGE_INVALID', 'Waktu selesai tidak boleh sebelum waktu mulai.');
      ensureExists(db, 'programs', programId, 'program_id', 'Program');
      db.transaction(() => {
      updateByAllowlist(db, { table: 'activities', pk: 'activity_id', id: activityId, values: body,
        allowed: ['program_id', 'activity_name', 'description', 'location', 'start_datetime', 'end_datetime', 'status'] });
        if (programId !== current.program_id) for (const document of db.prepare('SELECT * FROM documents WHERE activity_id = ?').all(activityId)) ensureDocumentReferences(db, document);
      })();
      res.json({ data: { activity: ensureActivityExists(db, activityId) } });
    } catch (error) { next(error); }
  });

  app.delete('/api/activities/:activityId', authRequired, requireRole(...ADMINS), (req, res, next) => {
    try {
      const activityId = parse(idParam, req.params.activityId); ensureActivityExists(db, activityId);
      db.prepare('DELETE FROM activities WHERE activity_id = ?').run(activityId);
      res.json({ data: { message: 'Kegiatan berhasil dihapus.' } });
    } catch (error) { next(error); }
  });

  app.get('/api/activities/:activityId/progress', authRequired, (req, res, next) => {
    try {
      const activityId = parse(idParam, req.params.activityId); ensureActivityExists(db, activityId);
      const data = db.prepare(`SELECT ap.*, u.name AS updater_name FROM activity_progress ap JOIN users u ON u.user_id = ap.updated_by WHERE ap.activity_id = ? ORDER BY ap.updated_at DESC`).all(activityId);
      res.json({ data });
    } catch (error) { next(error); }
  });

  app.post('/api/activities/:activityId/progress', authRequired, requireRole(...WRITERS), (req, res, next) => {
    try {
      const activityId = parse(idParam, req.params.activityId); ensureActivityExists(db, activityId);
      const body = parse(progressSchema, req.body || {}); const progressId = newId(); const updatedAt = nowIso();
      db.prepare('INSERT INTO activity_progress (progress_id, activity_id, percentage, description, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(progressId, activityId, body.percentage, body.description, req.auth.user_id, updatedAt);
      res.status(201).json({ data: db.prepare(`SELECT ap.*, u.name AS updater_name FROM activity_progress ap JOIN users u ON u.user_id = ap.updated_by WHERE ap.progress_id = ?`).get(progressId) });
    } catch (error) { next(error); }
  });

  // Meetings, including general Secretariat meetings where program_id is NULL.
  app.get('/api/meetings', authRequired, (req, res) => {
    const includeOnlyGeneral = String(req.query.program_id || '').toLowerCase() === 'general';
    const queryForFilters = includeOnlyGeneral ? { ...req.query, program_id: undefined } : req.query;
    const filters = buildFilters(queryForFilters, [
      ['program_id', 'm.program_id', 'programId'],
      ['status', 'm.status', 'statusValue'],
      ['search', ['m.title', 'm.description', 'm.location'], 'searchValue'],
    ]);
    const clauses = filters.where ? filters.where.slice(6) : '';
    const finalClauses = [clauses, ...(includeOnlyGeneral ? ['m.program_id IS NULL'] : [])].filter(Boolean);
    const finalWhere = finalClauses.length ? `WHERE ${finalClauses.map(clause => `(${clause})`).join(' AND ')}` : '';
    const data = db.prepare(`SELECT m.*, p.program_name, u.name AS organizer_name,
      (SELECT COUNT(*) FROM attendances at WHERE at.meeting_id = m.meeting_id) AS participant_count,
      (SELECT COUNT(*) FROM attendances at WHERE at.meeting_id = m.meeting_id AND at.check_in IS NOT NULL) AS checked_in_count
      FROM meetings m LEFT JOIN programs p ON p.program_id = m.program_id JOIN users u ON u.user_id = m.organizer_id
      ${finalWhere} ORDER BY m.meeting_date DESC`).all(filters.values);
    res.json({ data });
  });

  app.post('/api/meetings', authRequired, requireRole(...WRITERS), (req, res, next) => {
    try {
      const body = parse(createMeetingSchema, req.body || {});
      if (body.program_id) ensureExists(db, 'programs', body.program_id, 'program_id', 'Program');
      const meetingId = newId();
      db.prepare(`INSERT INTO meetings (meeting_id, program_id, title, description, meeting_date, location, organizer_id, status)
        VALUES (@meeting_id, @program_id, @title, @description, @meeting_date, @location, @organizer_id, @status)`)
        .run({ ...body, meeting_id: meetingId, organizer_id: req.auth.user_id });
      res.status(201).json({ data: { meeting: ensureMeetingExists(db, meetingId) } });
    } catch (error) { next(error); }
  });

  app.get('/api/meetings/:meetingId', authRequired, (req, res, next) => {
    try {
      const meetingId = parse(idParam, req.params.meetingId); const meeting = ensureMeetingExists(db, meetingId);
      const attendance = db.prepare('SELECT * FROM attendances WHERE meeting_id = ? ORDER BY participant_name').all(meetingId);
      const documents = db.prepare('SELECT * FROM documents WHERE meeting_id = ? ORDER BY uploaded_at DESC').all(meetingId);
      res.json({ data: { meeting, attendances: attendance, documents } });
    } catch (error) { next(error); }
  });

  app.patch('/api/meetings/:meetingId', authRequired, requireRole(...WRITERS), (req, res, next) => {
    try {
      const meetingId = parse(idParam, req.params.meetingId); const current = ensureMeetingExists(db, meetingId);
      const body = parse(updateMeetingSchema, req.body || {});
      const newProgramId = Object.hasOwn(body, 'program_id') ? body.program_id : current.program_id;
      if (newProgramId) ensureExists(db, 'programs', newProgramId, 'program_id', 'Program');
      db.transaction(() => {
      updateByAllowlist(db, { table: 'meetings', pk: 'meeting_id', id: meetingId, values: body,
        allowed: ['program_id', 'title', 'description', 'meeting_date', 'location', 'status'] });
        if (newProgramId !== current.program_id) for (const document of db.prepare('SELECT * FROM documents WHERE meeting_id = ?').all(meetingId)) ensureDocumentReferences(db, document);
      })();
      res.json({ data: { meeting: ensureMeetingExists(db, meetingId) } });
    } catch (error) { next(error); }
  });

  app.delete('/api/meetings/:meetingId', authRequired, requireRole(...ADMINS), (req, res, next) => {
    try {
      const meetingId = parse(idParam, req.params.meetingId); ensureMeetingExists(db, meetingId);
      db.prepare('DELETE FROM meetings WHERE meeting_id = ?').run(meetingId);
      res.json({ data: { message: 'Rapat berhasil dihapus.' } });
    } catch (error) { next(error); }
  });

  app.get('/api/meetings/:meetingId/attendances', authRequired, (req, res, next) => {
    try {
      const meetingId = parse(idParam, req.params.meetingId); ensureMeetingExists(db, meetingId);
      const data = db.prepare(`SELECT a.*, u.name AS linked_user_name, u.email AS linked_user_email FROM attendances a LEFT JOIN users u ON u.user_id = a.user_id WHERE a.meeting_id = ? ORDER BY a.participant_name`).all(meetingId);
      res.json({ data });
    } catch (error) { next(error); }
  });

  app.post('/api/meetings/:meetingId/attendances', authRequired, requireRole(...WRITERS), (req, res, next) => {
    try {
      const meetingId = parse(idParam, req.params.meetingId); ensureMeetingExists(db, meetingId);
      const body = parse(createAttendanceSchema, req.body || {});
      let linkedUser = null;
      if (body.user_id) {
        linkedUser = requireRow(db.prepare('SELECT user_id, name, phone, status FROM users WHERE user_id = ?').get(body.user_id), 'Pengguna');
        if (linkedUser.status !== 'Active') fail(400, 'USER_INACTIVE', 'Pengguna nonaktif tidak dapat didaftarkan sebagai peserta.');
      }
      const participantName = body.participant_name || linkedUser?.name;
      if (!participantName || participantName.trim().length < 2) fail(400, 'PARTICIPANT_NAME_REQUIRED', 'Nama peserta wajib diisi untuk peserta eksternal.');
      const attendanceId = newId();
      db.prepare(`INSERT INTO attendances (attendance_id, meeting_id, user_id, participant_name, phone, institution, position, check_in)
        VALUES (?, ?, ?, ?, ?, ?, ?, NULL)`).run(attendanceId, meetingId, body.user_id, participantName.trim(), body.phone || linkedUser?.phone || '', body.institution, body.position);
      res.status(201).json({ data: db.prepare('SELECT * FROM attendances WHERE attendance_id = ?').get(attendanceId) });
    } catch (error) { next(error); }
  });

  app.post('/api/meetings/:meetingId/attendances/:attendanceId/check-in', authRequired, requireRole(...WRITERS), (req, res, next) => {
    try {
      const meetingId = parse(idParam, req.params.meetingId); const attendanceId = parse(idParam, req.params.attendanceId);
      ensureMeetingExists(db, meetingId);
      const attendance = requireRow(db.prepare('SELECT * FROM attendances WHERE attendance_id = ? AND meeting_id = ?').get(attendanceId, meetingId), 'Data absensi');
      if (attendance.check_in) return res.json({ data: { attendance, already_checked_in: true, message: 'Peserta sudah melakukan check-in sebelumnya.' } });
      const checkedInAt = nowIso();
      const changed = db.prepare('UPDATE attendances SET check_in = ? WHERE attendance_id = ? AND check_in IS NULL').run(checkedInAt, attendanceId).changes;
      res.json({ data: { attendance: db.prepare('SELECT * FROM attendances WHERE attendance_id = ?').get(attendanceId), already_checked_in: changed === 0 } });
    } catch (error) { next(error); }
  });

  // Documents store Google Drive metadata/URL, not the file bytes themselves.
  app.get('/api/documents', authRequired, (req, res) => {
    const filters = buildFilters(req.query, [
      ['program_id', 'd.program_id', 'programId'],
      ['activity_id', 'd.activity_id', 'activityId'],
      ['meeting_id', 'd.meeting_id', 'meetingId'],
      ['document_type', 'd.document_type', 'documentType'],
      ['search', ['d.document_name', 'd.document_type'], 'searchValue'],
    ]);
    const data = db.prepare(`SELECT d.*, u.name AS uploader_name, p.program_name, a.activity_name, m.title AS meeting_title
      FROM documents d JOIN users u ON u.user_id = d.uploaded_by
      LEFT JOIN programs p ON p.program_id = d.program_id
      LEFT JOIN activities a ON a.activity_id = d.activity_id
      LEFT JOIN meetings m ON m.meeting_id = d.meeting_id
      ${filters.where} ORDER BY d.uploaded_at DESC`).all(filters.values);
    res.json({ data });
  });

  app.post('/api/documents', authRequired, requireRole(...WRITERS), (req, res, next) => {
    try {
      const body = parse(createDocumentSchema, req.body || {});
      if (!allowedDriveUrl(body.drive_url)) fail(400, 'INVALID_DRIVE_URL', 'Gunakan tautan HTTPS dari drive.google.com atau docs.google.com.');
      ensureDocumentReferences(db, body);
      const docId = newId();
      db.prepare(`INSERT INTO documents (document_id, program_id, activity_id, meeting_id, document_name, document_type, drive_url, uploaded_by, uploaded_at)
        VALUES (@document_id, @program_id, @activity_id, @meeting_id, @document_name, @document_type, @drive_url, @uploaded_by, @uploaded_at)`)
        .run({ ...body, document_id: docId, uploaded_by: req.auth.user_id, uploaded_at: nowIso() });
      res.status(201).json({ data: db.prepare('SELECT * FROM documents WHERE document_id = ?').get(docId) });
    } catch (error) { next(error); }
  });

  app.patch('/api/documents/:documentId', authRequired, requireRole(...WRITERS), (req, res, next) => {
    try {
      const documentId = parse(idParam, req.params.documentId);
      const current = requireRow(getById(db, 'documents', documentId, 'document_id'), 'Dokumen');
      const body = parse(updateDocumentSchema, req.body || {});
      const final = { ...current, ...body };
      if (!allowedDriveUrl(final.drive_url)) fail(400, 'INVALID_DRIVE_URL', 'Gunakan tautan HTTPS dari drive.google.com atau docs.google.com.');
      ensureDocumentReferences(db, final);
      updateByAllowlist(db, { table: 'documents', pk: 'document_id', id: documentId, values: body,
        allowed: ['program_id', 'activity_id', 'meeting_id', 'document_name', 'document_type', 'drive_url'] });
      res.json({ data: getById(db, 'documents', documentId, 'document_id') });
    } catch (error) { next(error); }
  });

  app.delete('/api/documents/:documentId', authRequired, requireRole(...WRITERS), (req, res, next) => {
    try {
      const documentId = parse(idParam, req.params.documentId); ensureExists(db, 'documents', documentId, 'document_id', 'Dokumen');
      db.prepare('DELETE FROM documents WHERE document_id = ?').run(documentId);
      res.json({ data: { message: 'Metadata dokumen berhasil dihapus. File Google Drive tidak dihapus.' } });
    } catch (error) { next(error); }
  });

  // Production single-origin mode: serve the built React app from Express when `npm run build` has generated dist/.
  // In development Vite remains a separate process and proxies /api to this server.
  const distDir = resolve(process.cwd(), 'dist');
  if (process.env.NODE_ENV === 'production' && existsSync(resolve(distDir, 'index.html'))) {
    app.use(express.static(distDir, { index: false, maxAge: '1h', etag: true }));
    app.get(/^(?!\/api(?:\/|$)).*/, (_req, res) => res.sendFile(resolve(distDir, 'index.html')));
  }

  // 404 and normalized errors. Do not return SQL details or stack traces to clients.
  app.use((_req, _res, next) => next(new HttpError(404, 'ROUTE_NOT_FOUND', 'Endpoint API tidak ditemukan.')));
  app.use((error, _req, res, _next) => {
    if (res.headersSent) return _next(error);
    if (error instanceof HttpError) {
      return res.status(error.status).json({ error: { code: error.code, message: error.message, ...(error.details ? { details: error.details } : {}) } });
    }
    if (error?.type === 'entity.too.large') return res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'Ukuran request melebihi batas 100 KB.' } });
    if (error?.name === 'ZodError' || error?.type === 'entity.parse.failed') return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Data yang dikirim belum valid.' } });
    if (isUniqueConstraint(error)) return res.status(409).json({ error: { code: 'DUPLICATE_RECORD', message: 'Data bertabrakan dengan data yang sudah ada.' } });
    if (isForeignKeyConstraint(error)) return res.status(409).json({ error: { code: 'RELATED_DATA_EXISTS', message: 'Data tidak dapat dihapus atau diubah karena masih memiliki relasi.' } });
    if (isAnyConstraint(error)) return res.status(400).json({ error: { code: 'DATA_CONSTRAINT_FAILED', message: 'Data tidak memenuhi aturan database.' } });
    // Development logs contain diagnostics; the response itself stays generic.
    if (process.env.NODE_ENV !== 'production') console.error('[API error]', error);
    else console.error('[API error]', { method: _req.method, code: error?.code || 'INTERNAL', name: error?.name });
    return res.status(500).json({ error: { code: 'INTERNAL_SERVER_ERROR', message: 'Terjadi kesalahan internal pada server.' } });
  });

  return { app, db };
}
