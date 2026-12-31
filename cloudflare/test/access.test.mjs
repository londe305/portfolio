import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyCloudflareAccessJwt } from '../src/auth/cloudflare-access.mjs';

test('rejects malformed Cloudflare Access JWT', async () => {
  await assert.rejects(
    verifyCloudflareAccessJwt('invalid', {
      TITAN_ACCESS_TEAM_DOMAIN: 'https://team.cloudflareaccess.com',
      TITAN_ACCESS_AUDIENCE: 'audience'
    }),
    /JWT Cloudflare Access invalide/
  );
});
