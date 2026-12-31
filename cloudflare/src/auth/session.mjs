const SESSION_COOKIE = 'titan_session';

function parseCookies(header) {
  return Object.fromEntries((header || '').split(';')
    .map(part => part.trim().split('=', 2))
    .filter(parts => parts.length === 2));
}

export function createSessionCookie(sessionId, { secure = true, sameSite = 'Lax', maxAge = 28800 } = {}) {
  const attributes = [
    `${SESSION_COOKIE}=${sessionId}`,
    'Path=/',
    'HttpOnly',
    `SameSite=${sameSite}`,
    `Max-Age=${maxAge}`
  ];
  if (secure) attributes.push('Secure');
  return attributes.join('; ');
}

export function clearSessionCookie({ secure = true, sameSite = 'Lax' } = {}) {
  const attributes = [
    `${SESSION_COOKIE}=`,
    'Path=/',
    'HttpOnly',
    `SameSite=${sameSite}`,
    'Max-Age=0'
  ];
  if (secure) attributes.push('Secure');
  return attributes.join('; ');
}

export async function requireAuthentication(request, env) {
  const accessJwt = request.headers.get('cf-access-jwt-assertion');
  if (accessJwt && env.TITAN_ACCESS_TEAM_DOMAIN) {
    const { verifyCloudflareAccessJwt } = await import('./cloudflare-access.mjs');
    const claims = await verifyCloudflareAccessJwt(accessJwt, env);
    return {
      subject: claims.sub || claims.email,
      email: claims.email,
      role: claims.email && env.TITAN_ADMIN_EMAILS?.split(',').map(value => value.trim()).includes(claims.email)
        ? 'admin'
        : 'viewer',
      authMethod: 'cloudflare-access',
      expiresAt: claims.exp * 1000
    };
  }

  const sessionCookie = request.headers.get('cookie') || '';
  const cookies = parseCookies(sessionCookie);
  const sessionId = cookies[SESSION_COOKIE];
  if (!sessionId) {
    const error = new Error('Authentification requise.');
    error.status = 401;
    throw error;
  }

  const revocation = await env.TITAN_KV.get(`revocation:${sessionId}`, 'json');
  const d1Revocation = env.TITAN_DB
    ? await env.TITAN_DB.prepare(
      'SELECT revoked_at, expires_at FROM session_revocations WHERE session_id = ?'
    ).bind(sessionId).first()
    : null;
  if (revocation || d1Revocation) {
    const error = new Error('Session révoquée.');
    error.status = 401;
    throw error;
  }

  const session = await env.TITAN_KV.get(`session:${sessionId}`, 'json');
  if (!session || session.expiresAt <= Date.now() || session.revokedAt) {
    const error = new Error('Session invalide ou expirée.');
    error.status = 401;
    throw error;
  }
  return session;
}

export async function revokeSession(env, sessionId) {
  if (!sessionId) return;
  const session = await env.TITAN_KV.get(`session:${sessionId}`, 'json');
  const expiresAt = session?.expiresAt || Date.now();
  const ttlSeconds = Math.max(1, Math.ceil((expiresAt - Date.now()) / 1000));
  const revocation = {
    sessionId,
    revokedAt: new Date().toISOString(),
    expiresAt
  };
  const tombstone = JSON.stringify(revocation);
  await env.TITAN_KV.put(`revocation:${sessionId}`, tombstone, { expirationTtl: ttlSeconds });
  if (env.TITAN_DB) {
    await env.TITAN_DB.prepare(
      `INSERT INTO session_revocations (session_id, revoked_at, expires_at)
       VALUES (?, ?, ?)
       ON CONFLICT(session_id) DO UPDATE SET
         revoked_at = excluded.revoked_at,
         expires_at = excluded.expires_at`
    ).bind(sessionId, revocation.revokedAt, new Date(expiresAt).toISOString()).run();
  }
  await env.TITAN_KV.delete(`session:${sessionId}`);
}
