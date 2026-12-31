import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test('Wrangler configuration contains no real secret values', async () => {
  const config = await readFile(path.join(__dirname, '..', 'wrangler.toml'), 'utf8');
  assert.doesNotMatch(config, /OPENAI_API_KEY\s*=\s*[^\r\n]+/);
  assert.doesNotMatch(config, /GITHUB_APP_PRIVATE_KEY\s*=\s*[^\r\n]+/);
  assert.doesNotMatch(config, /sk-[A-Za-z0-9_-]{20}/);
  assert.doesNotMatch(config, /TITAN_GITHUB_ACTIONS_TOKEN\s*=\s*"[^"]+"/);
});
