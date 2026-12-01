import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
const schema = readFileSync(new URL('../schema.sql', import.meta.url),'utf8');
function setup(t) {
  const db = new DatabaseSync(':memory:'); t.after(()=>db.close()); db.exec(schema);
  db.exec(`INSERT INTO roles VALUES ('r','Administrator');
    INSERT INTO users (user_id,role_id,name,email,password_hash,created_at) VALUES ('u','r','Test','test@example.test','not-a-real-hash','2026-01-01');
    INSERT INTO programs (program_id,program_name,start_date,end_date,created_by,created_at,updated_at) VALUES ('p','Program','2026-01-01','2026-12-31','u','2026-01-01','2026-01-01');
    INSERT INTO activities (activity_id,program_id,activity_name,start_datetime,end_datetime,created_by) VALUES ('a','p','Kegiatan','2026-01-01','2026-01-02','u');
    INSERT INTO meetings (meeting_id,title,meeting_date,organizer_id) VALUES ('m','Rapat','2026-01-01','u');`);
  return db;
}
test('ERD has exactly 11 tables, schema is rerunnable, FK enabled',t=>{
  const db=setup(t);db.exec(schema);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table'").get().n,11);
  assert.equal(db.prepare('PRAGMA foreign_keys').get().foreign_keys,1);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});
test('ERD rejects duplicate members and invalid progress and document context',t=>{
  const db=setup(t);
  db.exec("INSERT INTO program_members VALUES ('pm','p','u','PIC','2026-01-01')");
  assert.throws(()=>db.exec("INSERT INTO program_members VALUES ('pm2','p','u','Member','2026-01-01')"));
  assert.throws(()=>db.exec("INSERT INTO activity_progress VALUES ('x','a',101,'','u','2026-01-01')"));
  assert.throws(()=>db.exec("INSERT INTO documents (document_id,document_name,document_type,drive_url,uploaded_by,uploaded_at) VALUES ('d','Doc','Memo','https://drive.google.com','u','2026-01-01')"));
  assert.throws(()=>db.exec("DELETE FROM programs WHERE program_id='p'"));
});
test('OAuth identity is unique and attendance supports external participants',t=>{
  const db=setup(t);
  db.exec("INSERT INTO oauth_identities VALUES ('i','u','google','subject','test@example.test','2026-01-01')");
  assert.throws(()=>db.exec("INSERT INTO oauth_identities VALUES ('j','u','google','subject2','test@example.test','2026-01-01')"));
  assert.throws(()=>db.exec("INSERT INTO oauth_identities VALUES ('k','u','other','subject3','test@example.test','2026-01-01')"));
  db.exec("INSERT INTO attendances (attendance_id,meeting_id,participant_name) VALUES ('att','m','Guest')");
  assert.equal(db.prepare("SELECT user_id FROM attendances WHERE attendance_id='att'").get().user_id,null);
  db.exec("DELETE FROM meetings WHERE meeting_id='m'");
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM attendances').get().n,0);
});
