import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test('initial migration contains required tables', async () => {
  const sql = await readFile(path.join(__dirname, '..', 'migrations', '0001_initial.sql'), 'utf8');
  for (const table of ['executions', 'reports', 'agents', 'findings', 'corrections', 'approvals', 'pull_requests', 'audit_log']) {
    assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS ${table}`));
  }
});

test('indexes migration covers foreign-key-heavy tables', async () => {
  const sql = await readFile(path.join(__dirname, '..', 'migrations', '0002_indexes.sql'), 'utf8');
  assert.match(sql, /idx_reports_execution/);
  assert.match(sql, /idx_corrections_status/);
  assert.match(sql, /idx_approvals_status/);
});

test('security migration adds revocations and approval constraints', async () => {
  const sql = await readFile(path.join(__dirname, '..', 'migrations', '0003_security_fixes.sql'), 'utf8');
  assert.match(sql, /CREATE TABLE IF NOT EXISTS session_revocations/);
  assert.match(sql, /idx_approvals_one_pending/);
  assert.match(sql, /approvals_require_identity/);
  assert.match(sql, /approvals_require_decider/);
});

test('migrations apply to SQLite and enforce approval uniqueness and identity', async () => {
  const db = new DatabaseSync(':memory:');
  for (const file of ['0001_initial.sql', '0002_indexes.sql', '0003_security_fixes.sql']) {
    db.exec(await readFile(path.join(__dirname, '..', 'migrations', file), 'utf8'));
  }
  db.prepare(`INSERT INTO executions (id, mode, status, requested_by, started_at)
    VALUES (?, 'audit', 'queued', 'admin', ?)`).run('execution', new Date().toISOString());
  db.prepare(`INSERT INTO corrections (id, execution_id, risk, status, diff_hash, created_at, updated_at)
    VALUES (?, 'execution', 'LOW', 'proposed', ?, ?, ?)`)
    .run('correction', 'a'.repeat(64), new Date().toISOString(), new Date().toISOString());
  db.prepare(`INSERT INTO approvals (id, correction_id, status, diff_hash, requested_by, requested_at, expires_at)
    VALUES (?, 'correction', 'pending', ?, 'admin', ?, ?)`)
    .run('approval-1', 'a'.repeat(64), new Date().toISOString(), new Date(Date.now() + 60000).toISOString());

  assert.throws(() => db.prepare(`INSERT INTO approvals
    (id, correction_id, status, diff_hash, requested_by, requested_at, expires_at)
    VALUES (?, 'correction', 'pending', ?, 'admin', ?, ?)`)
    .run('approval-2', 'a'.repeat(64), new Date().toISOString(), new Date(Date.now() + 60000).toISOString()),
  /UNIQUE/);

  assert.throws(() => db.prepare(`INSERT INTO approvals
    (id, correction_id, status, diff_hash, requested_by, requested_at, expires_at)
    VALUES (?, 'correction', 'pending', ?, NULL, ?, ?)`)
    .run('approval-3', 'a'.repeat(64), new Date().toISOString(), new Date(Date.now() + 60000).toISOString()),
  /identity/);
});

test('migration requires an approval decider for terminal states', async () => {
  const db = new DatabaseSync(':memory:');
  for (const file of ['0001_initial.sql', '0002_indexes.sql', '0003_security_fixes.sql']) {
    db.exec(await readFile(path.join(__dirname, '..', 'migrations', file), 'utf8'));
  }
  db.prepare(`INSERT INTO executions (id, mode, status, requested_by, started_at)
    VALUES (?, 'audit', 'queued', 'admin', ?)`).run('execution', new Date().toISOString());
  db.prepare(`INSERT INTO corrections (id, execution_id, risk, status, diff_hash, created_at, updated_at)
    VALUES (?, 'execution', 'LOW', 'proposed', ?, ?, ?)`)
    .run('correction', 'a'.repeat(64), new Date().toISOString(), new Date().toISOString());
  db.prepare(`INSERT INTO approvals (id, correction_id, status, diff_hash, requested_by, requested_at, expires_at)
    VALUES (?, 'correction', 'pending', ?, 'admin', ?, ?)`)
    .run('approval', 'a'.repeat(64), new Date().toISOString(), new Date(Date.now() + 60000).toISOString());

  assert.throws(() => db.prepare(
    "UPDATE approvals SET status = 'approved', approved_by = NULL WHERE id = 'approval'"
  ).run(), /decider/);
});

test('migration rejects approval audit without terminal approval and duplicate audit', async () => {
  const db = new DatabaseSync(':memory:');
  for (const file of ['0001_initial.sql', '0002_indexes.sql', '0003_security_fixes.sql']) {
    db.exec(await readFile(path.join(__dirname, '..', 'migrations', file), 'utf8'));
  }
  db.prepare(`INSERT INTO executions (id, mode, status, requested_by, started_at)
    VALUES (?, 'audit', 'queued', 'admin', ?)`).run('execution', new Date().toISOString());
  db.prepare(`INSERT INTO corrections (id, execution_id, risk, status, diff_hash, created_at, updated_at)
    VALUES (?, 'execution', 'LOW', 'proposed', ?, ?, ?)`)
    .run('correction', 'a'.repeat(64), new Date().toISOString(), new Date().toISOString());
  db.prepare(`INSERT INTO approvals (id, correction_id, status, diff_hash, requested_by, requested_at, expires_at)
    VALUES (?, 'correction', 'pending', ?, 'admin', ?, ?)`)
    .run('approval', 'a'.repeat(64), new Date().toISOString(), new Date(Date.now() + 60000).toISOString());

  assert.throws(() => db.prepare(`INSERT INTO audit_log
    (execution_id, actor, action, target, result, reason, created_at)
    VALUES ('execution', 'admin', 'approve-correction', 'correction', 'approved', NULL, ?)`)
    .run(new Date().toISOString()), /terminal approval/);

  db.prepare(`UPDATE approvals SET status = 'approved', approved_by = 'admin', decided_at = ? WHERE id = 'approval'`)
    .run(new Date().toISOString());
  db.prepare(`INSERT INTO audit_log
    (execution_id, actor, action, target, result, reason, created_at)
    VALUES ('execution', 'admin', 'approve-correction', 'correction', 'approved', NULL, ?)`)
    .run(new Date().toISOString());
  assert.throws(() => db.prepare(`INSERT INTO audit_log
    (execution_id, actor, action, target, result, reason, created_at)
    VALUES ('execution', 'admin', 'approve-correction', 'correction', 'approved', NULL, ?)`)
    .run(new Date().toISOString()), /already exists/);
});
