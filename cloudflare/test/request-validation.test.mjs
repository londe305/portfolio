import test from 'node:test';
import assert from 'node:assert/strict';
import { validateRoute, readJson } from '../src/validation/request-validation.mjs';

test('accepts documented routes', () => {
  const route = validateRoute(new Request('https://example.test/api/titan/status'));
  assert.equal(route.action, 'status');
});

test('rejects unknown routes', () => {
  assert.throws(() => validateRoute(new Request('https://example.test/api/titan/arbitrary')), /non autorisée/);
});

test('rejects invalid JSON', async () => {
  const request = new Request('https://example.test/api/titan/audit', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{'
  });
  await assert.rejects(readJson(request), /JSON invalide/);
});

test('rejects oversized JSON', async () => {
  const request = new Request('https://example.test/api/titan/audit', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ value: 'x'.repeat(70000) })
  });
  await assert.rejects(readJson(request, { maxBytes: 65536 }), /trop volumineux/);
});

test('all documented routes are accepted', () => {
  const cases = [
    ['GET', '/api/titan/status'],
    ['GET', '/api/titan/agents'],
    ['GET', '/api/titan/reports'],
    ['GET', '/api/titan/reports/report-1'],
    ['GET', '/api/titan/corrections'],
    ['GET', '/api/titan/pull-requests'],
    ['POST', '/api/titan/audit'],
    ['POST', '/api/titan/dry-run-fix'],
    ['POST', '/api/titan/approvals/correction-1/approve'],
    ['POST', '/api/titan/approvals/correction-1/reject']
  ];
  for (const [method, pathname] of cases) {
    const route = validateRoute(new Request(`https://example.test${pathname}`, { method }));
    assert.ok(route.action);
  }
});
