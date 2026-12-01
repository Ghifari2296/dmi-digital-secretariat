import 'dotenv/config';
import Database from 'better-sqlite3';
import { mkdirSync, existsSync, chmodSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
const source = resolve(process.env.DB_PATH || './server/data/dmi.sqlite');
const target = resolve(process.argv[2] || `./backups/dmi-${new Date().toISOString().replace(/[:.]/g,'-')}.sqlite`);
if (source === target || existsSync(target)) throw new Error('Target backup harus file baru.');
mkdirSync(dirname(target), { recursive: true, mode: 0o700 });
const db = new Database(source, { readonly: true, fileMustExist: true });
try {
  await db.backup(target);
  chmodSync(target, 0o600);
  const copy = new Database(target, { readonly: true, fileMustExist: true });
  try {
    if (copy.pragma('integrity_check', { simple: true }) !== 'ok' || copy.pragma('foreign_key_check').length) throw new Error('Backup gagal pemeriksaan integritas.');
  } finally { copy.close(); }
  console.log(`Backup terverifikasi: ${target}`);
} finally { db.close(); }
