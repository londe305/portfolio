export function corsHeaders(request, env) {
  const origin = request.headers.get('origin');
  const allowedOrigin = env.TITAN_ALLOWED_ORIGIN || '';
  if (!origin) return {};
  if (origin !== allowedOrigin) return {};
  return {
    'access-control-allow-origin': allowedOrigin,
    'access-control-allow-credentials': 'true',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': 'Accept, Content-Type, X-Titan-CSRF',
    'vary': 'Origin'
  };
}

export function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...extraHeaders
    }
  });
}

export function jsonError(message, status = 500, extraHeaders = {}) {
  return jsonResponse({ error: message }, status, extraHeaders);
}
