import 'dotenv/config';
import { openDatabase, createAdmin } from '../db.js';

const email = process.env.BOOTSTRAP_ADMIN_EMAIL;
const name = process.env.BOOTSTRAP_ADMIN_NAME;
const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
if (!email || !name || !password) {
  console.error('Akun admin belum dibuat. Tetapkan BOOTSTRAP_ADMIN_EMAIL, BOOTSTRAP_ADMIN_NAME, dan BOOTSTRAP_ADMIN_PASSWORD hanya untuk proses ini, lalu jalankan npm run create-admin.');
  process.exit(1);
}
const db = openDatabase(process.env.DB_PATH || './server/data/dmi.sqlite');
try {
  const user = await createAdmin(db, { name, email, password });
  console.log(`Administrator berhasil dibuat: ${user.email}`);
  console.log('Password disimpan sebagai bcrypt password_hash; akun baru tidak diberi sesi login otomatis.');
} catch (error) {
  console.error(`Gagal membuat Administrator: ${error.message}`);
  process.exitCode = 1;
} finally {
  db.close();
}
