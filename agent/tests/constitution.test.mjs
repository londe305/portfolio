import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadPortfolioConstitution, createAgentContext } from '../core/constitution-loader.mjs';
import { runAnalysisCycle } from '../core/orchestrator.mjs';
import { isProtectedResource } from '../core/protected-resources.mjs';
import { specialists } from '../specialists/index.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repositoryRoot = path.resolve(__dirname, '..', '..');
const originalPath = path.join(repositoryRoot, 'TITAN_AI_CONSTITUTION.md');
const integratedPath = path.join(repositoryRoot, 'agent', 'prompts', 'portfolio-constitution.md');

test('the integrated constitution is a byte-for-byte copy', async () => {
  const [original, integrated] = await Promise.all([
    readFile(originalPath),
    readFile(integratedPath)
  ]);

  assert.deepEqual(integrated, original);
  assert.equal(
    createHash('sha256').update(integrated).digest('hex'),
    createHash('sha256').update(original).digest('hex')
  );
});

test('the constitution is loaded before an analysis cycle', async () => {
  const result = await runAnalysisCycle();

  assert.equal(result.constitutionLoaded, true);
  assert.ok(result.constitutionCharacters > 0);
  assert.equal(result.agents.length, 6);
  assert.equal(result.agents.every(agent => agent.receivesConstitution), true);
});

test('each specialist can receive the constitution', async () => {
  assert.equal(specialists.length, 6);
  for (const specialist of specialists) {
    const context = await specialist.prepareContext();
    assert.equal(context.agentName, specialist.name);
    assert.equal(context.constitution, await loadPortfolioConstitution());
  }
});

test('both constitution locations are protected resources', async () => {
  assert.equal(await isProtectedResource('TITAN_AI_CONSTITUTION.md'), true);
  assert.equal(await isProtectedResource('agent/prompts/portfolio-constitution.md'), true);
  assert.equal(await isProtectedResource('js/main.js'), false);
});

test('an agent context requires a name', async () => {
  await assert.rejects(createAgentContext(''), /nom de l'agent est requis/i);
});
