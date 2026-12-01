import 'dotenv/config';
import { createServer } from 'node:http';
import { openDatabase } from './db.js';
import { createApp } from './app.js';

const port = Number(process.env.API_PORT) || 4000;
const host = process.env.API_HOST || '127.0.0.1';
const db = openDatabase(process.env.DB_PATH || './server/data/dmi.sqlite');
const { app } = createApp({ db });
const server = createServer(app);

server.listen(port, host, () => {
  console.log(`DMI Digital Secretariat API aktif di http://${host}:${port}`);
  console.log(`Health check: http://${host}:${port}/api/health`);
  console.log(`Database: ${process.env.DB_PATH || './server/data/dmi.sqlite'}`);
  const count = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
  if (count === 0) console.warn('Belum ada pengguna. Buat akun Administrator dengan: npm run create-admin');
});

function shutdown(signal) {
  console.log(`\n${signal}: menutup server...`);
  server.close(() => {
    try { db.close(); } finally { process.exit(0); }
  });
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
