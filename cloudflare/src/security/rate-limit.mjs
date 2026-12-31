export async function applyRateLimit(request, env, identity) {
  const key = `rate:${identity.subject}:${new URL(request.url).pathname}`;
  const current = Number(await env.TITAN_KV.get(key) || 0);
  const limit = Number(env.TITAN_RATE_LIMIT || 30);
  if (current >= limit) {
    const error = new Error('Limite de requêtes atteinte.');
    error.status = 429;
    throw error;
  }
  await env.TITAN_KV.put(key, String(current + 1), { expirationTtl: 60 });
}
