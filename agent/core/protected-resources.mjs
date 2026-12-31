import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const POLICY_PATH = path.resolve(__dirname, '..', 'policies', 'protected-files.json');

export async function loadProtectedResources() {
  const policy = JSON.parse(await readFile(POLICY_PATH, 'utf8'));
  return policy;
}

export async function isProtectedResource(resourcePath) {
  const normalized = resourcePath.replaceAll('\\', '/').replace(/^\.?\//, '');
  const policy = await loadProtectedResources();
  return policy.protectedResources.some(resource => resource.replaceAll('\\', '/') === normalized);
}
