import test from 'node:test';
import assert from 'node:assert/strict';
import { D1Service } from '../src/services/d1.mjs';
import { KVService } from '../src/services/kv.mjs';
import { GitHubActionsService } from '../src/services/github-actions.mjs';
import { GitHubAppService } from '../src/services/github-app.mjs';

test('D1 service reports unconfigured state', async () => {
  assert.deepEqual(await new D1Service(null).status(), { configured: false });
});

test('KV service tolerates missing binding', async () => {
  const kv = new KVService(null);
  assert.equal(await kv.get('key'), null);
  await kv.put('key', 'value');
});

test('GitHub Actions service refuses unconfigured dispatch', async () => {
  const service = new GitHubActionsService({});
  await assert.rejects(service.dispatch({ action: 'audit', executionId: 'titan-test' }), /non configuré/);
});

test('GitHub Actions service rejects arbitrary actions', async () => {
  const service = new GitHubActionsService({
    dispatchUrl: 'https://example.test',
    token: 'mock'
  });
  await assert.rejects(service.dispatch({ action: 'shell', executionId: 'titan-test' }), /non autorisée/);
});

test('GitHub App service refuses unconfigured secret', async () => {
  const service = new GitHubAppService({});
  await assert.rejects(service.getInstallationToken(), /non configurée/);
});

test('GitHub Actions service never calls network in local mock', async () => {
  let called = false;
  const service = new GitHubActionsService({
    dispatchUrl: 'https://example.test',
    token: 'mock',
    fetchImpl: async () => {
      called = true;
      return { ok: true };
    }
  });
  const result = await service.dispatch({ action: 'audit', executionId: 'titan-test' });
  assert.equal(called, true);
  assert.deepEqual(result, { dispatched: true });
});

test('D1 createExecution rejects invalid modes', async () => {
  const database = {
    prepare() { return { bind() { return this; }, async run() {} }; }
  };
  await assert.rejects(new D1Service(database).createExecution('id', 'shell', 'user'), /Mode d'exécution invalide/);
});

test('D1 approval rejects a changed diff hash', async () => {
  const database = {
    prepare(sql) {
      if (sql.includes('FROM approvals')) {
        return {
          bind() {
            return {
              async first() {
                return {
                  id: 'approval',
                  correction_id: 'correction',
                  status: 'pending',
                  diff_hash: 'a'.repeat(64),
                  expires_at: new Date(Date.now() + 60000).toISOString()
                };
              }
            };
          }
        };
      }
      return { bind() { return { async run() {} }; } };
    }
  };
  await assert.rejects(
    new D1Service(database).decideApproval('approval', 'approve', 'admin', { diffHash: 'b'.repeat(64) }),
    /diff a changé/
  );
});

test('D1 approval rejects an incorrect authenticated owner', async () => {
  const database = {
    prepare(sql) {
      if (sql.includes('FROM approvals')) {
        return {
          bind() {
            return {
              async first() {
                return {
                  id: 'approval',
                  correction_id: 'correction',
                  status: 'pending',
                  requested_by: 'owner@example.test',
                  diff_hash: 'a'.repeat(64),
                  expires_at: new Date(Date.now() + 60000).toISOString()
                };
              },
              async run() {}
            };
          }
        };
      }
      return { bind() { return { async run() {} }; } };
    }
  };
  await assert.rejects(
    new D1Service(database).decideApproval('approval', 'approve', 'other@example.test', { diffHash: 'a'.repeat(64) }),
    /non autorisé/
  );
});

test('D1 approval rejects update without a changed row', async () => {
  const database = {
    prepare(sql) {
      if (sql.includes('FROM approvals')) {
        return {
          bind() {
            return {
              async first() {
                return {
                  id: 'approval',
                  correction_id: 'correction',
                  execution_id: 'execution',
                  status: 'pending',
                  requested_by: 'admin',
                  diff_hash: 'a'.repeat(64),
                  expires_at: new Date(Date.now() + 60000).toISOString()
                };
              }
            };
          }
        };
      }
      return { bind() { return this; } };
    },
    async batch() {
      return [
        { meta: { changes: 0 } },
        { meta: { changes: 1 } },
        { meta: { changes: 1 } }
      ];
    }
  };
  await assert.rejects(
    new D1Service(database).decideApproval('approval', 'approve', 'admin', { diffHash: 'a'.repeat(64) }),
    /sans modification effective/
  );
});

test('D1 approval consumes approval, correction and audit atomically', async () => {
  const database = {
    prepare(sql) {
      if (sql.includes('FROM approvals')) {
        return {
          bind() {
            return {
              async first() {
                return {
                  id: 'approval',
                  correction_id: 'correction',
                  execution_id: 'execution',
                  status: 'pending',
                  requested_by: 'admin',
                  diff_hash: 'a'.repeat(64),
                  expires_at: new Date(Date.now() + 60000).toISOString()
                };
              }
            };
          }
        };
      }
      return { bind() { return this; } };
    },
    async batch(statements) {
      assert.equal(statements.length, 3);
      return [
        { meta: { changes: 1 } },
        { meta: { changes: 1 } },
        { meta: { changes: 1 } }
      ];
    }
  };
  const result = await new D1Service(database).decideApproval(
    'approval',
    'approve',
    'admin',
    { diffHash: 'a'.repeat(64) }
  );
  assert.deepEqual(result, { id: 'approval', status: 'approved' });
});

test('D1 approval rejects concurrent double consumption', async () => {
  let consumed = false;
  const database = {
    prepare(sql) {
      if (sql.includes('FROM approvals')) {
        return {
          bind() {
            return {
              async first() {
                return {
                  id: 'approval',
                  correction_id: 'correction',
                  execution_id: 'execution',
                  status: 'pending',
                  requested_by: 'admin',
                  diff_hash: 'a'.repeat(64),
                  expires_at: new Date(Date.now() + 60000).toISOString()
                };
              }
            };
          }
        };
      }
      return { bind() { return this; } };
    },
    async batch() {
      if (consumed) return [
        { meta: { changes: 0 } },
        { meta: { changes: 0 } },
        { meta: { changes: 0 } }
      ];
      consumed = true;
      return [
        { meta: { changes: 1 } },
        { meta: { changes: 1 } },
        { meta: { changes: 1 } }
      ];
    }
  };
  const service = new D1Service(database);
  const first = service.decideApproval('approval', 'approve', 'admin', { diffHash: 'a'.repeat(64) });
  const second = service.decideApproval('approval', 'approve', 'admin', { diffHash: 'a'.repeat(64) });
  const results = await Promise.allSettled([first, second]);
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(results.filter(result => result.status === 'rejected').length, 1);
});
