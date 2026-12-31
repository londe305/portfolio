import test from 'node:test';
import assert from 'node:assert/strict';
import { requireAuthentication, createSessionCookie, clearSessionCookie, revokeSession } from '../src/auth/session.mjs';
import { requireCsrf } from '../src/auth/csrf.mjs';
import { requireRole } from '../src/auth/authorization.mjs';
import { applyRateLimit } from '../src/security/rate-limit.mjs';

test('authentication rejects public requests', async () => {
  await assert.rejects(requireAuthentication(new Request('https://example.test'), {
    TITAN_KV: { get: async () => null }
  }), /Authentification requise/);
});

test('session cookie uses secure HttpOnly attributes', () => {
  const cookie = createSessionCookie('session-id');
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /Secure/);
  assert.match(cookie, /SameSite=Lax/);
});

test('session revocation invalidates the stored session', async () => {
  const values = new Map();
  values.set('session:session-id', JSON.stringify({ subject: 'user', role: 'viewer', expiresAt: Date.now() + 60000 }));
  const env = {
    TITAN_KV: {
      async get(key) { return values.get(key) || null; },
      async put(key, value) { values.set(key, value); },
      async delete(key) { values.delete(key); }
    }
  };
  await revokeSession(env, 'session-id');
  assert.equal(values.has('session:session-id'), false);
});

test('D1 tombstone remains authoritative after session deletion', async () => {
  const values = new Map();
  values.set('session:session-id', JSON.stringify({
    subject: 'user',
    role: 'viewer',
    expiresAt: Date.now() + 60000
  }));
  const env = {
    TITAN_KV: {
      async get(key) { return values.get(key) || null; },
      async put(key, value) { values.set(key, value); },
      async delete(key) { values.delete(key); }
    },
    TITAN_DB: {
      prepare() {
        return {
          bind() {
            return {
              async first() {
                return {
                  session_id: 'session-id',
                  revoked_at: new Date().toISOString(),
                  expires_at: new Date(Date.now() + 60000).toISOString()
                };
              },
              async run() {}
            };
          }
        };
      }
    }
  };
  await revokeSession(env, 'session-id');
  await assert.rejects(requireAuthentication(new Request('https://example.test', {
    headers: { cookie: 'titan_session=session-id' }
  }), env), /révoquée/i);
});

test('repeated revocation is idempotent', async () => {
  const values = new Map();
  const env = {
    TITAN_KV: {
      async get(key) { return values.get(key) || null; },
      async put(key, value) { values.set(key, value); },
      async delete(key) { values.delete(key); }
    },
    TITAN_DB: {
      prepare() {
        return {
          bind() {
            return {
              async run() {}
            };
          }
        };
      }
    }
  };
  await revokeSession(env, 'session-id');
  await revokeSession(env, 'session-id');
  assert.match(await env.TITAN_KV.get('revocation:session-id'), /session-id/);
});

test('CSRF rejects POST without token', async () => {
  await assert.rejects(requireCsrf(new Request('https://example.test', {
    method: 'POST',
    headers: { cookie: 'titan_session=session-id' }
  }), {}), /CSRF/);
});

test('authorization rejects viewer for operator route', () => {
  assert.throws(() => requireRole({ role: 'viewer' }, ['operator', 'admin']), /Autorisation insuffisante/);
});

test('rate limiter rejects duplicate burst', async () => {
  const values = new Map();
  const env = {
    TITAN_RATE_LIMIT: '1',
    TITAN_KV: {
      async get(key) { return values.get(key) || null; },
      async put(key, value) { values.set(key, value); }
    }
  };
  await applyRateLimit(new Request('https://example.test/api/titan/status'), env, { subject: 'user' });
  await assert.rejects(applyRateLimit(new Request('https://example.test/api/titan/status'), env, { subject: 'user' }), /Limite/);
});
