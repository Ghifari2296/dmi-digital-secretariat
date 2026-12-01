import Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';
import { validNewPassword } from './security.js';
import { randomUUID } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync, mkdirSync } from 'node:fs';

const here = dirname(fileURLToPath(import.meta.url));
const schema = readFileSync(resolve(here, 'schema.sql'), 'utf8');
const DEFAULT_ROLES = [
  { role_id: 'role-admin', role_name: 'Administrator' },
  { role_id: 'role-staff', role_name: 'Staff' },
  { role_id: 'role-supervisor', role_name: 'Supervisor' },
  { role_id: 'role-pimpinan', role_name: 'Pimpinan' },
];

export function openDatabase(dbPath = process.env.DB_PATH || './server/data/dmi.sqlite') {
  const resolvedPath = dbPath === ':memory:' ? dbPath : resolve(process.cwd(), dbPath);
  if (resolvedPath !== ':memory:') mkdirSync(dirname(resolvedPath), { recursive: true });
  const db = new Database(resolvedPath);
  db.pragma('foreign_keys = ON');
  db.pragma('journal_mode = WAL');
  db.pragma('busy_timeout = 5000');
  db.exec(schema);
  const addRole = db.prepare('INSERT OR IGNORE INTO roles (role_id, role_name) VALUES (@role_id, @role_name)');
  const seedRoles = db.transaction(() => DEFAULT_ROLES.forEach(role => addRole.run(role)));
  seedRoles();
  return db;
}

export function getBcryptRounds() {
  const configured = Number(process.env.BCRYPT_ROUNDS);
  if (process.env.NODE_ENV === 'test' && Number.isInteger(configured) && configured >= 4 && configured <= 14) return configured;
  if (Number.isInteger(configured) && configured >= 10 && configured <= 14) return configured;
  return 12;
}

export async function createAdmin(db, { name, email, password }) {
  const cleanName = String(name || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPassword = String(password || '');
  if (cleanName.length < 2 || cleanName.length > 120) throw new Error('Nama admin harus 2–120 karakter.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanEmail.length > 254) throw new Error('Email admin tidak valid.');
  if (!validNewPassword(cleanPassword)) throw new Error('Password admin harus minimal 12 karakter dan maksimal 72 byte UTF-8.');
  const userCount = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
  if (userCount > 0) throw new Error('Bootstrap admin hanya dapat dijalankan pada database yang belum memiliki pengguna. Gunakan API administrasi untuk akun tambahan.');
  const existing = db.prepare('SELECT user_id FROM users WHERE email = ? COLLATE NOCASE').get(cleanEmail);
  if (existing) throw new Error('Email tersebut sudah terdaftar. Tidak ada perubahan pada akun yang ada.');
  const role = db.prepare("SELECT role_id FROM roles WHERE role_name = 'Administrator'").get();
  const passwordHash = await bcrypt.hash(cleanPassword, getBcryptRounds());
  const userId = randomUUID();
  db.transaction(() => {
  if (db.prepare('SELECT COUNT(*) AS count FROM users').get().count > 0) throw new Error('Bootstrap admin hanya untuk database kosong.');
  db.prepare(`INSERT INTO users (user_id, role_id, name, email, phone, password_hash, division, status, created_at)
    VALUES (?, ?, ?, ?, '', ?, 'Sekretariat Digital', 'Active', ?)`)
    .run(userId, role.role_id, cleanName, cleanEmail, passwordHash, new Date().toISOString());
  }).immediate();
  return { user_id: userId, email: cleanEmail, name: cleanName, role_id: role.role_id };
}

export function cleanExpiredSessions(db, now = new Date().toISOString()) {
  return db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now).changes;
}

export { DEFAULT_ROLES };
