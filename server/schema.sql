PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS roles (
  role_id TEXT PRIMARY KEY,
  role_name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS users (
  user_id TEXT PRIMARY KEY,
  role_id TEXT NOT NULL,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  email TEXT NOT NULL COLLATE NOCASE UNIQUE,
  phone TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  division TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive')),
  created_at TEXT NOT NULL,
  FOREIGN KEY (role_id) REFERENCES roles(role_id) ON UPDATE CASCADE ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_users_role_id ON users(role_id);
CREATE INDEX IF NOT EXISTS idx_users_status ON users(status);

CREATE TABLE IF NOT EXISTS programs (
  program_id TEXT PRIMARY KEY,
  program_name TEXT NOT NULL CHECK (length(trim(program_name)) > 0),
  description TEXT NOT NULL DEFAULT '',
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Planned' CHECK (status IN ('Planned', 'Active', 'Completed', 'Cancelled')),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (end_date >= start_date),
  FOREIGN KEY (created_by) REFERENCES users(user_id) ON UPDATE CASCADE ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_programs_status ON programs(status);
CREATE INDEX IF NOT EXISTS idx_programs_created_by ON programs(created_by);

CREATE TABLE IF NOT EXISTS program_members (
  program_member_id TEXT PRIMARY KEY,
  program_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  member_role TEXT NOT NULL DEFAULT 'Member' CHECK (member_role IN ('PIC', 'Member', 'Supervisor')),
  joined_at TEXT NOT NULL,
  UNIQUE (program_id, user_id),
  FOREIGN KEY (program_id) REFERENCES programs(program_id) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(user_id) ON UPDATE CASCADE ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_program_members_user_id ON program_members(user_id);

CREATE TABLE IF NOT EXISTS activities (
  activity_id TEXT PRIMARY KEY,
  program_id TEXT NOT NULL,
  activity_name TEXT NOT NULL CHECK (length(trim(activity_name)) > 0),
  description TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  start_datetime TEXT NOT NULL,
  end_datetime TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Planned' CHECK (status IN ('Planned', 'Ongoing', 'Completed', 'Cancelled')),
  created_by TEXT NOT NULL,
  CHECK (end_datetime >= start_datetime),
  FOREIGN KEY (program_id) REFERENCES programs(program_id) ON UPDATE CASCADE ON DELETE RESTRICT,
  FOREIGN KEY (created_by) REFERENCES users(user_id) ON UPDATE CASCADE ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_activities_program_id ON activities(program_id);
CREATE INDEX IF NOT EXISTS idx_activities_status ON activities(status);

CREATE TABLE IF NOT EXISTS activity_progress (
  progress_id TEXT PRIMARY KEY,
  activity_id TEXT NOT NULL,
  percentage REAL NOT NULL CHECK (percentage >= 0 AND percentage <= 100),
  description TEXT NOT NULL DEFAULT '',
  updated_by TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (activity_id) REFERENCES activities(activity_id) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (updated_by) REFERENCES users(user_id) ON UPDATE CASCADE ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_activity_progress_activity_id ON activity_progress(activity_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS meetings (
  meeting_id TEXT PRIMARY KEY,
  program_id TEXT NULL,
  title TEXT NOT NULL CHECK (length(trim(title)) > 0),
  description TEXT NOT NULL DEFAULT '',
  meeting_date TEXT NOT NULL,
  location TEXT NOT NULL DEFAULT '',
  organizer_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Planned' CHECK (status IN ('Planned', 'Ongoing', 'Completed', 'Cancelled')),
  FOREIGN KEY (program_id) REFERENCES programs(program_id) ON UPDATE CASCADE ON DELETE RESTRICT,
  FOREIGN KEY (organizer_id) REFERENCES users(user_id) ON UPDATE CASCADE ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_meetings_program_id ON meetings(program_id);
CREATE INDEX IF NOT EXISTS idx_meetings_meeting_date ON meetings(meeting_date);

CREATE TABLE IF NOT EXISTS attendances (
  attendance_id TEXT PRIMARY KEY,
  meeting_id TEXT NOT NULL,
  user_id TEXT NULL,
  participant_name TEXT NOT NULL CHECK (length(trim(participant_name)) > 0),
  phone TEXT NOT NULL DEFAULT '',
  institution TEXT NOT NULL DEFAULT '',
  position TEXT NOT NULL DEFAULT '',
  check_in TEXT NULL,
  FOREIGN KEY (meeting_id) REFERENCES meetings(meeting_id) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(user_id) ON UPDATE CASCADE ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_attendances_meeting_id ON attendances(meeting_id);
CREATE INDEX IF NOT EXISTS idx_attendances_user_id ON attendances(user_id);

CREATE TABLE IF NOT EXISTS documents (
  document_id TEXT PRIMARY KEY,
  program_id TEXT NULL,
  activity_id TEXT NULL,
  meeting_id TEXT NULL,
  document_name TEXT NOT NULL CHECK (length(trim(document_name)) > 0),
  document_type TEXT NOT NULL,
  drive_url TEXT NOT NULL,
  uploaded_by TEXT NOT NULL,
  uploaded_at TEXT NOT NULL,
  CHECK (program_id IS NOT NULL OR activity_id IS NOT NULL OR meeting_id IS NOT NULL),
  FOREIGN KEY (program_id) REFERENCES programs(program_id) ON UPDATE CASCADE ON DELETE RESTRICT,
  FOREIGN KEY (activity_id) REFERENCES activities(activity_id) ON UPDATE CASCADE ON DELETE RESTRICT,
  FOREIGN KEY (meeting_id) REFERENCES meetings(meeting_id) ON UPDATE CASCADE ON DELETE RESTRICT,
  FOREIGN KEY (uploaded_by) REFERENCES users(user_id) ON UPDATE CASCADE ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_documents_program_id ON documents(program_id);
CREATE INDEX IF NOT EXISTS idx_documents_activity_id ON documents(activity_id);
CREATE INDEX IF NOT EXISTS idx_documents_meeting_id ON documents(meeting_id);

-- Infra table (not a business entity in the ERD): sessions are server-side and only token hashes are stored.
CREATE TABLE IF NOT EXISTS sessions (
  session_id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  ip_address TEXT NOT NULL DEFAULT '',
  user_agent TEXT NOT NULL DEFAULT '',
  FOREIGN KEY (user_id) REFERENCES users(user_id) ON UPDATE CASCADE ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

-- OAuth identities are linked to existing internal accounts; provider tokens are not persisted.
CREATE TABLE IF NOT EXISTS oauth_identities (
  identity_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(user_id) ON UPDATE CASCADE ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK(provider = 'google'),
  provider_subject TEXT NOT NULL,
  email_at_link TEXT NOT NULL,
  linked_at TEXT NOT NULL,
  UNIQUE(provider, provider_subject),
  UNIQUE(provider, user_id)
);
CREATE INDEX IF NOT EXISTS idx_oauth_user ON oauth_identities(user_id);
