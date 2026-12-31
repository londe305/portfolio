import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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
