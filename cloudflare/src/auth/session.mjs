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
  if (!session) return;
  await env.TITAN_KV.put(`session:${sessionId}`, JSON.stringify({
    ...session,
    revokedAt: new Date().toISOString()
  }), { expirationTtl: 60 });
  await env.TITAN_KV.delete(`session:${sessionId}`);
}
