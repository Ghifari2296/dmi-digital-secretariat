import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { createServer } from 'node:http';
import { openDatabase, createAdmin } from '../db.js';
import { createApp } from '../app.js';

process.env.NODE_ENV = 'test';
process.env.BCRYPT_ROUNDS = '4';

async function startTestApi(t) {
  const db = openDatabase(':memory:');
  const admin = await createAdmin(db, {
    name: 'Admin Test DMI',
    email: 'admin.test@dmi.local',
    password: 'Test-Password-Secure-2026',
  });
  const stored = db.prepare('SELECT password_hash FROM users WHERE user_id = ?').get(admin.user_id);
  assert.notEqual(stored.password_hash, 'Test-Password-Secure-2026');
  assert.equal(await bcrypt.compare('Test-Password-Secure-2026', stored.password_hash), true);

  const { app } = createApp({ db, allowedOrigins: 'http://localhost:5173' });
  const server = createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  let cookie = '';
  async function call(path, { method = 'GET', body, authenticated = true, headers = {} } = {}) {
    const requestHeaders = { ...headers };
    if (body !== undefined) requestHeaders['content-type'] = 'application/json';
    if (authenticated && cookie) requestHeaders.cookie = cookie;
    const response = await fetch(`${base}${path}`, { method, headers: requestHeaders, body: body === undefined ? undefined : JSON.stringify(body) });
    const rawSetCookie = response.headers.get('set-cookie');
    if (rawSetCookie && rawSetCookie.includes('dmi_session=')) cookie = rawSetCookie.split(';')[0];
    const raw = await response.text();
    return { response, data: raw ? JSON.parse(raw) : null };
  }
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    db.close();
  });
  return { db, admin, call, setCookie(value) { cookie = value; }, getCookie() { return cookie; } };
}

test('auth session, ERD relationships, and business routes work end-to-end', async t => {
  const api = await startTestApi(t);
  const health = await api.call('/api/health', { authenticated: false });
  assert.equal(health.response.status, 200);
  assert.equal(health.data.data.database, 'ok');
  const noSession = await api.call('/api/auth/me', { authenticated: false });
  assert.equal(noSession.response.status, 401);

  const badLogin = await api.call('/api/auth/login', { method: 'POST', authenticated: false, body: { email: 'admin.test@dmi.local', password: 'wrong' } });
  assert.equal(badLogin.response.status, 401);
  const login = await api.call('/api/auth/login', { method: 'POST', authenticated: false, body: { email: 'admin.test@dmi.local', password: 'Test-Password-Secure-2026' } });
  assert.equal(login.response.status, 200);
  assert.equal(login.data.data.user.role_name, 'Administrator');
  assert.ok(api.getCookie().startsWith('dmi_session='));

  const me = await api.call('/api/auth/me');
  assert.equal(me.response.status, 200);
  assert.equal(me.data.data.user.email, 'admin.test@dmi.local');
  assert.equal(Object.hasOwn(me.data.data.user, 'password_hash'), false);

  const bootstrap = await api.call('/api/bootstrap');
  assert.equal(bootstrap.response.status, 200);
  assert.deepEqual(bootstrap.data.data.roles.map(role => role.role_name).sort(), ['Administrator', 'Pimpinan', 'Staff', 'Supervisor'].sort());
  assert.equal(bootstrap.data.data.users.length, 1);
  assert.equal(Object.hasOwn(bootstrap.data.data.users[0], 'password_hash'), false);
  assert.deepEqual(bootstrap.data.data.programs, []);

  const invalidProgram = await api.call('/api/programs', { method: 'POST', body: { program_name: 'X', start_date: '2026-10-30', end_date: '2026-10-01' } });
  assert.equal(invalidProgram.response.status, 400);

  const programResponse = await api.call('/api/programs', { method: 'POST', body: {
    program_name: 'Program Test Akustik', description: 'Program untuk tes API', start_date: '2026-10-01', end_date: '2026-12-31', status: 'Active',
  } });
  assert.equal(programResponse.response.status, 201, JSON.stringify(programResponse.data));
  const program = programResponse.data.data.program;
  const list = await api.call('/api/programs?status=Active');
  assert.equal(list.response.status, 200);
  assert.equal(list.data.data.length, 1);

  const another = await api.call('/api/users', { method: 'POST', body: {
    name: 'Staff Test', email: 'staff.test@dmi.local', password: 'Staff-Password-Secure-2026', role_id: 'role-staff', status: 'Active',
  } });
  assert.equal(another.response.status, 201, JSON.stringify(another.data));
  const staff = api.db.prepare('SELECT * FROM users WHERE email = ?').get('staff.test@dmi.local');
  assert.ok(staff.password_hash.startsWith('$2'));
  assert.notEqual(staff.password_hash, 'Staff-Password-Secure-2026');

  const activityResponse = await api.call('/api/activities', { method: 'POST', body: {
    program_id: program.program_id, activity_name: 'Survey Lokasi', description: 'Survei awal', location: 'Jakarta',
    start_datetime: '2026-11-01T09:00:00.000Z', end_datetime: '2026-11-01T12:00:00.000Z', status: 'Planned',
  } });
  assert.equal(activityResponse.response.status, 201, JSON.stringify(activityResponse.data));
  const activityId = activityResponse.data.data.activity.activity_id;
  const p1 = await api.call(`/api/activities/${activityId}/progress`, { method: 'POST', body: { percentage: 25, description: 'Persiapan peserta' } });
  const p2 = await api.call(`/api/activities/${activityId}/progress`, { method: 'POST', body: { percentage: 60, description: 'Survey berlangsung' } });
  assert.equal(p1.response.status, 201);
  assert.equal(p2.response.status, 201);
  const history = await api.call(`/api/activities/${activityId}/progress`);
  assert.equal(history.data.data.length, 2, 'Progress harus disimpan sebagai riwayat, bukan ditimpa');

  const generalMeeting = await api.call('/api/meetings', { method: 'POST', body: {
    program_id: null, title: 'Rapat Internal Sekretariat', description: 'Rapat umum tanpa program',
    meeting_date: '2026-11-02T09:00:00.000Z', location: 'Ruang Rapat', status: 'Planned',
  } });
  assert.equal(generalMeeting.response.status, 201, JSON.stringify(generalMeeting.data));
  const meetingId = generalMeeting.data.data.meeting.meeting_id;
  assert.equal(generalMeeting.data.data.meeting.program_id, null);

  const attendanceResponse = await api.call(`/api/meetings/${meetingId}/attendances`, { method: 'POST', body: {
    participant_name: 'Peserta Eksternal', phone: '08123456789', institution: 'Mitra DMI', position: 'Koordinator',
  } });
  assert.equal(attendanceResponse.response.status, 201, JSON.stringify(attendanceResponse.data));
  assert.equal(attendanceResponse.data.data.user_id, null);
  const attendanceId = attendanceResponse.data.data.attendance_id;
  const checkin = await api.call(`/api/meetings/${meetingId}/attendances/${attendanceId}/check-in`, { method: 'POST', body: {} });
  assert.equal(checkin.response.status, 200);
  assert.ok(checkin.data.data.attendance.check_in);
  const checkinAgain = await api.call(`/api/meetings/${meetingId}/attendances/${attendanceId}/check-in`, { method: 'POST', body: {} });
  assert.equal(checkinAgain.data.data.already_checked_in, true);

  const document = await api.call('/api/documents', { method: 'POST', body: {
    program_id: program.program_id, activity_id: activityId, meeting_id: null, document_name: 'Proposal Program',
    document_type: 'Proposal', drive_url: 'https://drive.google.com/file/d/123456789/view',
  } });
  assert.equal(document.response.status, 201, JSON.stringify(document.data));
  const badDriveUrl = await api.call('/api/documents', { method: 'POST', body: {
    program_id: program.program_id, document_name: 'Link Palsu', document_type: 'Laporan', drive_url: 'https://example.com/file',
  } });
  assert.equal(badDriveUrl.response.status, 400);

  const blockedDelete = await api.call(`/api/programs/${program.program_id}`, { method: 'DELETE' });
  assert.equal(blockedDelete.response.status, 409, 'Program dengan relasi anak tidak boleh dihapus secara tidak sengaja');

  const logout = await api.call('/api/auth/logout', { method: 'POST' });
  assert.equal(logout.response.status, 200);
  const afterLogout = await api.call('/api/auth/me');
  assert.equal(afterLogout.response.status, 401);
});

test('password change validates current credentials and revokes the old session', async t => {
  const api = await startTestApi(t);
  const login = await api.call('/api/auth/login', { method: 'POST', authenticated: false, body: { email: 'admin.test@dmi.local', password: 'Test-Password-Secure-2026' } });
  assert.equal(login.response.status, 200);
  const badChange = await api.call('/api/auth/change-password', { method: 'POST', body: { current_password: 'wrong-password', new_password: 'Another-Password-Secure-2026' } });
  assert.equal(badChange.response.status, 400);
  const changed = await api.call('/api/auth/change-password', { method: 'POST', body: { current_password: 'Test-Password-Secure-2026', new_password: 'Another-Password-Secure-2026' } });
  assert.equal(changed.response.status, 200);
  const staleSession = await api.call('/api/auth/me');
  assert.equal(staleSession.response.status, 401);
  const oldLogin = await api.call('/api/auth/login', { method: 'POST', authenticated: false, body: { email: 'admin.test@dmi.local', password: 'Test-Password-Secure-2026' } });
  assert.equal(oldLogin.response.status, 401);
  const newLogin = await api.call('/api/auth/login', { method: 'POST', authenticated: false, body: { email: 'admin.test@dmi.local', password: 'Another-Password-Secure-2026' } });
  assert.equal(newLogin.response.status, 200);
});

test('Pimpinan is read-only and CORS rejects unknown browser origins', async t => {
  const api = await startTestApi(t);
  const adminLogin = await api.call('/api/auth/login', { method: 'POST', authenticated: false, body: { email: 'admin.test@dmi.local', password: 'Test-Password-Secure-2026' } });
  assert.equal(adminLogin.response.status, 200);
  const created = await api.call('/api/users', { method: 'POST', body: {
    name: 'Pimpinan Test', email: 'pimpinan.test@dmi.local', password: 'Pimpinan-Password-2026', role_id: 'role-pimpinan', status: 'Active',
  } });
  assert.equal(created.response.status, 201);
  const login = await api.call('/api/auth/login', { method: 'POST', authenticated: false, body: { email: 'pimpinan.test@dmi.local', password: 'Pimpinan-Password-2026' } });
  assert.equal(login.response.status, 200);
  const adminEndpoint = await api.call('/api/users');
  assert.equal(adminEndpoint.response.status, 403, 'Administrasi akun hanya untuk Administrator');
  const rejected = await api.call('/api/programs', { method: 'POST', headers: { origin: 'https://attacker.example' }, body: {
    program_name: 'Akses Tidak Diizinkan', start_date: '2026-10-01', end_date: '2026-12-01', status: 'Planned',
  } });
  assert.equal(rejected.response.status, 403);
  const programsWrite = await api.call('/api/programs', { method: 'POST', body: {
    program_name: 'Akses Baca Saja', start_date: '2026-10-01', end_date: '2026-12-01', status: 'Planned',
  } });
  assert.equal(programsWrite.response.status, 403);
  const programsRead = await api.call('/api/programs');
  assert.equal(programsRead.response.status, 200);
});

test('program member uniqueness, protected administrator, and cross-program document consistency', async t => {
  const api = await startTestApi(t);
  const login = await api.call('/api/auth/login', {method:'POST',body:{email:'admin.test@dmi.local',password:'Test-Password-Secure-2026'}});
  assert.equal(login.response.status,200);
  const self = await api.call(`/api/users/${api.admin.user_id}`,{method:'PATCH',body:{status:'Inactive'}});
  assert.equal(self.response.status,400);
  const mk = name => api.call('/api/programs',{method:'POST',body:{program_name:name,start_date:'2026-01-01',end_date:'2026-12-31'}});
  const first=(await mk('Program One')).data.data.program.program_id;
  const second=(await mk('Program Two')).data.data.program.program_id;
  const member=()=>api.call(`/api/programs/${first}/members`,{method:'POST',body:{user_id:api.admin.user_id,member_role:'PIC'}});
  assert.equal((await member()).response.status,201);
  assert.equal((await member()).response.status,409);
  const activity=(await api.call('/api/activities',{method:'POST',body:{program_id:first,activity_name:'Test activity',start_datetime:'2026-01-01T09:00:00Z',end_datetime:'2026-01-01T10:00:00Z'}})).data.data.activity.activity_id;
  const doc=await api.call('/api/documents',{method:'POST',body:{program_id:first,activity_id:activity,document_name:'Test document',document_type:'Memo',drive_url:'https://drive.google.com/file/d/123/view'}});
  assert.equal(doc.response.status,201);
  const move=await api.call(`/api/activities/${activity}`,{method:'PATCH',body:{program_id:second}});
  assert.equal(move.response.status,400);
  assert.equal(api.db.prepare('SELECT program_id FROM activities WHERE activity_id=?').get(activity).program_id,first);
  const unknown=await api.call('/api/auth/providers',{authenticated:false});
  assert.equal(unknown.response.status,200);
  assert.equal(unknown.data.data.google,false);
  assert.equal((await api.call('/api/auth/google/start',{authenticated:false})).response.status,404);
});


test('private API responses are not cached and cross-site mutations are blocked', async t => {
  const api = await startTestApi(t);
  const login = await api.call('/api/auth/login', { method: 'POST', authenticated: false, body: { email: 'admin.test@dmi.local', password: 'Test-Password-Secure-2026' } });
  assert.equal(login.response.status, 200);
  assert.match(login.response.headers.get('cache-control') || '', /no-store/i);
  const cookie = login.response.headers.get('set-cookie') || '';
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /SameSite=Lax/i);
  assert.match(cookie, /Path=\//i);
  const bootstrap = await api.call('/api/bootstrap');
  assert.match(bootstrap.response.headers.get('cache-control') || '', /no-store/i);
  const crossSiteMutation = await api.call('/api/programs', { method: 'POST', headers: { 'sec-fetch-site': 'cross-site' }, body: { program_name: 'Blocked Cross-Site Write', start_date: '2026-01-01', end_date: '2026-12-31' } });
  assert.equal(crossSiteMutation.response.status, 403);
});

test('JSON request bodies larger than the configured limit return 413', async t => {
  const api = await startTestApi(t);
  const login = await api.call('/api/auth/login', { method: 'POST', authenticated: false, body: { email: 'admin.test@dmi.local', password: 'Test-Password-Secure-2026' } });
  assert.equal(login.response.status, 200);
  const oversized = await api.call('/api/programs', { method: 'POST', body: { program_name: 'Oversized payload', description: 'x'.repeat(101 * 1024), start_date: '2026-01-01', end_date: '2026-12-31' } });
  assert.equal(oversized.response.status, 413);
  assert.equal(oversized.data.error.code, 'PAYLOAD_TOO_LARGE');
});
