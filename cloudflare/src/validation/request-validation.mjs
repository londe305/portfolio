const ROUTES = [
  { method: 'GET', pattern: /^\/api\/titan\/status$/, action: 'status' },
  { method: 'GET', pattern: /^\/api\/titan\/agents$/, action: 'agents' },
  { method: 'GET', pattern: /^\/api\/titan\/reports$/, action: 'reports' },
  { method: 'GET', pattern: /^\/api\/titan\/reports\/([^/]+)$/, action: 'report-detail' },
  { method: 'GET', pattern: /^\/api\/titan\/corrections$/, action: 'corrections' },
  { method: 'GET', pattern: /^\/api\/titan\/pull-requests$/, action: 'pull-requests' },
  { method: 'POST', pattern: /^\/api\/titan\/audit$/, action: 'audit' },
  { method: 'POST', pattern: /^\/api\/titan\/dry-run-fix$/, action: 'dry-run-fix' },
  { method: 'POST', pattern: /^\/api\/titan\/approvals\/([^/]+)\/approve$/, action: 'approve' },
  { method: 'POST', pattern: /^\/api\/titan\/approvals\/([^/]+)\/reject$/, action: 'reject' }
];

export function validateRoute(request) {
  const url = new URL(request.url);
  const route = ROUTES.find(candidate =>
    candidate.method === request.method && candidate.pattern.test(url.pathname));
  if (!route) {
    const error = new Error('Route ou méthode non autorisée.');
    error.status = 404;
    throw error;
  }
  const match = url.pathname.match(route.pattern);
  return {
    action: route.action,
    target: match?.[1] || url.pathname,
    pathname: url.pathname
  };
}

export async function readJson(request, options = {}) {
  const contentType = request.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    const error = new Error('Content-Type JSON requis.');
    error.status = 415;
    throw error;
  }
  const text = await request.text();
  const max = options.maxBytes || 65536;
  if (new TextEncoder().encode(text).length > max) {
    const error = new Error('Corps de requête trop volumineux.');
    error.status = 413;
    throw error;
  }
  try {
    return JSON.parse(text || '{}');
  } catch {
    const error = new Error('JSON invalide.');
    error.status = 400;
    throw error;
  }
}
