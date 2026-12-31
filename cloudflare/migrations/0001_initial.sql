CREATE TABLE IF NOT EXISTS executions (
  id TEXT PRIMARY KEY,
  mode TEXT NOT NULL CHECK (mode IN ('audit','diagnostic','dry-run-fix')),
  status TEXT NOT NULL CHECK (status IN ('queued','running','completed','failed','cancelled')),
  requested_by TEXT NOT NULL,
  github_run_id TEXT,
  started_at TEXT NOT NULL,
  completed_at TEXT,
  error_message TEXT
);

CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  execution_id TEXT NOT NULL REFERENCES executions(id),
  report_hash TEXT NOT NULL,
  score INTEGER CHECK (score BETWEEN 0 AND 100),
  result TEXT NOT NULL,
  data_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS agents (
  id TEXT PRIMARY KEY,
  execution_id TEXT NOT NULL REFERENCES executions(id),
  name TEXT NOT NULL CHECK (name IN ('code','design','security','seo','cyberwatch','language')),
  status TEXT NOT NULL CHECK (status IN ('queued','running','completed','failed')),
  files_analyzed INTEGER NOT NULL DEFAULT 0,
  issues_count INTEGER NOT NULL DEFAULT 0,
  started_at TEXT,
  completed_at TEXT,
  UNIQUE(execution_id, name)
);

CREATE TABLE IF NOT EXISTS findings (
  id TEXT PRIMARY KEY,
  execution_id TEXT NOT NULL REFERENCES executions(id),
  agent TEXT NOT NULL,
  file TEXT,
  line INTEGER,
  severity TEXT NOT NULL CHECK (severity IN ('LOW','MEDIUM','HIGH','CRITICAL')),
  impact TEXT NOT NULL,
  description TEXT NOT NULL,
  evidence TEXT NOT NULL,
  recommendation TEXT NOT NULL,
  confidence REAL NOT NULL CHECK (confidence BETWEEN 0 AND 1),
  dedupe_key TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(execution_id, dedupe_key)
);

CREATE TABLE IF NOT EXISTS corrections (
  id TEXT PRIMARY KEY,
  execution_id TEXT NOT NULL REFERENCES executions(id),
  finding_id TEXT REFERENCES findings(id),
  risk TEXT NOT NOT NULL CHECK (risk IN ('LOW','MEDIUM','HIGH','CRITICAL')),
  status TEXT NOT NULL CHECK (status IN ('proposed','pending_approval','approved','rejected','failed','applied','blocked')),
  diff_hash TEXT,
  branch_name TEXT,
  patch_json TEXT,
  tests_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS approvals (
  id TEXT PRIMARY KEY,
  correction_id TEXT NOT NULL REFERENCES corrections(id),
  status TEXT NOT NULL CHECK (status IN ('pending','approved','rejected','expired')),
  diff_hash TEXT NOT NULL,
  requested_by TEXT,
  approved_by TEXT,
  requested_at TEXT NOT NULL,
  decided_at TEXT,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS pull_requests (
  id TEXT PRIMARY KEY,
  correction_id TEXT NOT NULL REFERENCES corrections(id),
  github_pr_number INTEGER,
  github_pr_url TEXT,
  status TEXT NOT NULL CHECK (status IN ('prepared','opened','closed','merged','failed')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  execution_id TEXT,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  target TEXT,
  result TEXT NOT NULL,
  reason TEXT,
  created_at TEXT NOT NULL
);
