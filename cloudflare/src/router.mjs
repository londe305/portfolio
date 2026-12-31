import { corsHeaders, jsonError, jsonResponse } from './security/http.mjs';
import { requireAuthentication } from './auth/session.mjs';
import { requireCsrf } from './auth/csrf.mjs';
import { validateRoute } from './validation/request-validation.mjs';
import { applyRateLimit } from './security/rate-limit.mjs';
import { auditLog } from './security/audit-log.mjs';
import { createRoutes } from './routes/index.mjs';

export async function handleRequest(request, env, ctx) {
  const cors = corsHeaders(request, env);
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: cors });
  }
  try {
    const route = validateRoute(request);
    const identity = await requireAuthentication(request, env);
    await requireCsrf(request, env);
    await applyRateLimit(request, env, identity);
    const routes = createRoutes(env, ctx);
    const response = await routes(route, request, identity);
    await auditLog(env, {
      actor: identity.subject,
      action: route.action,
      target: route.target,
      result: 'completed'
    });
    const headers = new Headers(response.headers);
    Object.entries(cors).forEach(([key, value]) => headers.set(key, value));
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers
    });
  } catch (error) {
    const status = error.status || 500;
    await auditLog(env, {
      actor: 'unknown',
      action: 'request',
      target: new URL(request.url).pathname,
      result: 'failed',
      reason: status >= 500 ? 'internal_error' : (error.code || error.message)
    }).catch(() => {});
    return jsonError(error.message || 'Erreur interne.', status, cors);
  }
}
