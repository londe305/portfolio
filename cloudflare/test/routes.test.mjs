import test from 'node:test';
import assert from 'node:assert/strict';
import { handleRequest } from '../src/router.mjs';

function createEnv(overrides = {}) {
  const values = new Map([
    ['session:session-id', JSON.stringify({
      subject: 'admin@example.test',
      role: 'admin',
      expiresAt: Date.now() + 60000,
      csrfToken: 'csrf'
    })]
  ]);
  const db = {
    prepare(sql) {
      if (sql.includes('SELECT score FROM reports')) {
        return { async first() { return null; } };
      }
      if (sql.includes('COUNT(*)')) {
        return {
          async first() { return { count: 0 }; }
        };
      }
      if (sql.includes('INSERT INTO audit_log')) {
        return { bind() { return { async run() {} }; } };
      }
      if (sql.includes('INSERT INTO executions')) {
        return { bind() { return { async run() {} }; } };
      }
      if (sql.includes('FROM agents')) {
        return { async all() { return { results: [] }; } };
      }
      if (sql.includes('FROM reports')) {
        return { async all() { return { results: [] }; }, bind() { return { async first() { return null; } }; } };
      }
      if (sql.includes('FROM corrections')) {
        return { async all() { return { results: [] }; } };
      }
      if (sql.includes('FROM pull_requests')) {
        return { async all() { return { results: [] }; } };
      }
      return { bind() { return { async run() {}, async first() { return null; }, async all() { return { results: [] }; } }; } };
    }
  };
  return {
    TITAN_DB: db,
    TITAN_KV: {
      async get(key) {
        const value = values.get(key);
        return value ? JSON.parse(value) : null;
      },
      async put(key, value) { values.set(key, value); },
      async delete(key) { values.delete(key); }
    },
    TITAN_ALLOWED_ORIGIN: 'https://example.test',
    TITAN_RATE_LIMIT: '100',
    TITAN_GITHUB_ACTIONS_DISPATCH_URL: null,
    ...overrides
  };
}

function authenticatedRequest(path, options = {}) {
  return new Request(`https://api.example.test${path}`, {
    ...options,
    headers: {
      cookie: 'titan_session=session-id',
      origin: 'https://example.test',
      ...(options.headers || {})
    }
  });
}

test('GET status returns JSON and CORS headers', async () => {
  const response = await handleRequest(authenticatedRequest('/api/titan/status'), createEnv(), {});
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('access-control-allow-origin'), 'https://example.test');
  assert.equal((await response.json()).configured, true);
});

test('unauthenticated request is rejected', async () => {
  const response = await handleRequest(new Request('https://api.example.test/api/titan/status'), createEnv(), {});
  assert.equal(response.status, 401);
});

test('POST without CSRF is rejected', async () => {
  const response = await handleRequest(authenticatedRequest('/api/titan/audit', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}'
  }), createEnv(), {});
  assert.equal(response.status, 403);
});

test('invalid JSON is rejected', async () => {
  const response = await handleRequest(authenticatedRequest('/api/titan/audit', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-titan-csrf': 'csrf'
    },
    body: '{'
  }), createEnv(), {});
  assert.equal(response.status, 400);
});

test('OPTIONS returns CORS preflight', async () => {
  const response = await handleRequest(new Request('https://api.example.test/api/titan/audit', {
    method: 'OPTIONS',
    headers: { origin: 'https://example.test' }
  }), createEnv(), {});
  assert.equal(response.status, 204);
  assert.equal(response.headers.get('access-control-allow-origin'), 'https://example.test');
});
