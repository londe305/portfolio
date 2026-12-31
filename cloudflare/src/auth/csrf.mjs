export async function requireCsrf(request, env) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) return;
  const token = request.headers.get('x-titan-csrf');
  const cookies = Object.fromEntries((request.headers.get('cookie') || '').split(';')
    .map(part => part.trim().split('=', 2))
    .filter(parts => parts.length === 2));
  const sessionId = cookies.titan_session;
  if (!token || !sessionId) {
    const error = new Error('Jeton CSRF requis.');
    error.status = 403;
    throw error;
  }
  const session = await env.TITAN_KV.get(`session:${sessionId}`, 'json');
  const d1Revocation = env.TITAN_DB
    ? await env.TITAN_DB.prepare(
      'SELECT revoked_at FROM session_revocations WHERE session_id = ?'
    ).bind(sessionId).first()
    : null;
  if (!session || d1Revocation || token !== session.csrfToken) {
    const error = new Error('Jeton CSRF invalide.');
    error.status = 403;
    throw error;
  }
}
