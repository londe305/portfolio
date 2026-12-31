import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../../', import.meta.url);

test('dashboard component and assets exist', async () => {
  const [component, css, script] = await Promise.all([
    readFile(new URL('components/titan-dashboard.html', root), 'utf8'),
    readFile(new URL('css/titan-dashboard.css', root), 'utf8'),
    readFile(new URL('js/titan-dashboard.js', root), 'utf8')
  ]);
  assert.match(component, /id="titan"/);
  assert.match(component, /data-titan-action="audit"/);
  assert.match(css, /prefers-reduced-motion/);
  assert.match(script, /apiRequest/);
});

test('dashboard is registered in the dynamic component loader', async () => {
  const [main, index] = await Promise.all([
    readFile(new URL('js/main.js', root), 'utf8'),
    readFile(new URL('index.html', root), 'utf8')
  ]);
  assert.match(main, /titan-dashboard/);
  assert.match(main, /initTitanDashboard/);
  assert.match(index, /titan-dashboard-mount/);
  assert.match(index, /css\/titan-dashboard\.css/);
});

test('dashboard does not contain inline onclick handlers', async () => {
  const component = await readFile(new URL('components/titan-dashboard.html', root), 'utf8');
  assert.doesNotMatch(component, /\bonclick\s*=/i);
});

test('dashboard frontend has no secret-like API keys', async () => {
  const script = await readFile(new URL('js/titan-dashboard.js', root), 'utf8');
  assert.doesNotMatch(script, /OPENAI_API_KEY|GITHUB_APP_TOKEN|sk-[A-Za-z0-9_-]{20}/);
});
