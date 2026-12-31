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
      if (sql.includes('SELECT * FROM approvals')) {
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
