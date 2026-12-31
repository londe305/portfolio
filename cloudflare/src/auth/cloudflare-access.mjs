function base64UrlDecode(value) {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
  return atob(padded);
}

function decodeJson(value) {
  return JSON.parse(base64UrlDecode(value));
}

export async function verifyCloudflareAccessJwt(token, env) {
  const parts = token.split('.');
  if (parts.length !== 3) {
    const error = new Error('JWT Cloudflare Access invalide.');
    error.status = 401;
    throw error;
  }
  const header = decodeJson(parts[0]);
  const payload = decodeJson(parts[1]);
  if (header.alg !== 'RS256' || !header.kid) {
    const error = new Error('Algorithme JWT Cloudflare Access refusé.');
    error.status = 401;
    throw error;
  }
  if (!payload.exp || payload.exp * 1000 <= Date.now()) {
    const error = new Error('JWT Cloudflare Access expiré.');
    error.status = 401;
    throw error;
  }
  const issuer = env.TITAN_ACCESS_TEAM_DOMAIN;
  if (!issuer || payload.iss !== issuer || payload.aud !== env.TITAN_ACCESS_AUDIENCE) {
    const error = new Error('JWT Cloudflare Access non autorisé.');
    error.status = 401;
    throw error;
  }

  const keysUrl = env.TITAN_ACCESS_CERTS_URL || `${issuer}/cdn-cgi/access/certs`;
  const response = await fetch(keysUrl);
  if (!response.ok) {
    const error = new Error('Impossible de charger les clés Cloudflare Access.');
    error.status = 503;
    throw error;
  }
  const jwks = await response.json();
  const jwk = jwks.keys?.find(key => key.kid === header.kid);
  if (!jwk) {
    const error = new Error('Clé Cloudflare Access inconnue.');
    error.status = 401;
    throw error;
  }
  const publicKey = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );
  const signature = Uint8Array.from(atob(parts[2].replace(/-/g, '+').replace(/_/g, '/')
    .padEnd(Math.ceil(parts[2].length / 4) * 4, '=')), character => character.charCodeAt(0));
  const verified = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    publicKey,
    signature,
    new TextEncoder().encode(`${parts[0]}.${parts[1]}`)
  );
  if (!verified) {
    const error = new Error('Signature Cloudflare Access invalide.');
    error.status = 401;
    throw error;
  }
  return payload;
}
