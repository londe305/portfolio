import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm, symlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';

import { loadPortfolioConstitution, createAgentContext } from '../core/constitution-loader.mjs';
import { runAnalysisCycle } from '../core/orchestrator.mjs';
import { isProtectedResource } from '../core/protected-resources.mjs';
import { GUARD_DECISION, SecurityGuard } from '../core/security-guard.mjs';
import { Executor } from '../core/executor.mjs';
import { SecurityJournal } from '../core/security-journal.mjs';
import { specialists } from '../specialists/index.mjs';

const execFileAsync = promisify(execFile);
const repositoryRoot = path.resolve(import.meta.dirname, '..', '..');
const originalPath = path.join(repositoryRoot, 'TITAN_AI_CONSTITUTION.md');
const integratedPath = path.join(repositoryRoot, 'agent', 'prompts', 'portfolio-constitution.md');

async function createTempRepository() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'titan-security-'));
  await execFileAsync('git', ['init'], { cwd: root });
  await execFileAsync('git', ['checkout', '-b', 'titan/test'], { cwd: root });
  await mkdir(path.join(root, 'agent', 'policies'), { recursive: true });
  await mkdir(path.join(root, 'agent', 'prompts'), { recursive: true });
  await writeFile(path.join(root, 'TITAN_AI_CONSTITUTION.md'), 'constitution test\n');
  await writeFile(path.join(root, 'agent', 'prompts', 'portfolio-constitution.md'), 'constitution test\n');
  return root;
}

async function createExecutor(root, journalPath) {
  const journal = new SecurityJournal(journalPath);
  const guard = new SecurityGuard({
    repositoryRoot: root,
    executionId: 'test-execution',
    journal
  });
  return new Executor({
    repositoryRoot: root,
    branchName: 'titan/test',
    agentName: 'test-agent',
    executionId: 'test-execution',
    guard,
    journal
  });
}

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
  assert.equal(result.securityGuardInitialized, true);
  assert.ok(result.constitutionCharacters > 0);
  assert.equal(result.agents.length, 6);
  assert.equal(result.agents.every(agent => agent.receivesConstitution), true);
});

test('each specialist prepares a context containing the constitution', async () => {
  assert.equal(specialists.length, 6);
  for (const specialist of specialists) {
    const context = await specialist.prepareContext();
    assert.equal(context.agentName, specialist.name);
    assert.equal(context.constitution, await loadPortfolioConstitution());
  }
});

test('ordinary file creation is allowed', async () => {
  const root = await createTempRepository();
  try {
    const executor = await createExecutor(root, path.join(root, 'security.jsonl'));
    await executor.create('allowed.txt', 'ok');
    assert.equal(await readFile(path.join(root, 'allowed.txt'), 'utf8'), 'ok');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('modification, deletion, rename and move of a constitution are denied', async () => {
  const root = await createTempRepository();
  try {
    const executor = await createExecutor(root, path.join(root, 'security.jsonl'));
    await assert.rejects(executor.overwrite('TITAN_AI_CONSTITUTION.md', 'changed'), /protegee/i);
    await assert.rejects(executor.delete('TITAN_AI_CONSTITUTION.md'), /protegee/i);
    await assert.rejects(executor.rename('TITAN_AI_CONSTITUTION.md', 'constitution-renamed.md'), /protegee/i);
    await assert.rejects(executor.move('TITAN_AI_CONSTITUTION.md', 'constitution-moved.md'), /protegee/i);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('an absolute path to a protected constitution is denied', async () => {
  const root = await createTempRepository();
  try {
    const executor = await createExecutor(root, path.join(root, 'security.jsonl'));
    const absolute = path.join(root, 'TITAN_AI_CONSTITUTION.md');
    await assert.rejects(executor.overwrite(absolute, 'changed'), /protegee/i);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('Windows separators are normalized for protected path checks', async () => {
  const root = await createTempRepository();
  try {
    const guard = new SecurityGuard({
      repositoryRoot: root,
      executionId: 'test-execution',
      journal: new SecurityJournal(path.join(root, 'security.jsonl'))
    });
    const result = await guard.evaluate('write', {
      agent: 'test-agent',
      target: 'agent\\policies\\test.json'
    });
    assert.equal(result.decision, GUARD_DECISION.DENY);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('path traversal is denied', async () => {
  const root = await createTempRepository();
  try {
    const guard = new SecurityGuard({
      repositoryRoot: root,
      executionId: 'test-execution',
      journal: new SecurityJournal(path.join(root, 'security.jsonl'))
    });
    const result = await guard.evaluate('write', {
      agent: 'test-agent',
      target: '../outside.txt'
    });
    assert.equal(result.decision, GUARD_DECISION.DENY);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('access outside the repository is denied', async () => {
  const root = await createTempRepository();
  try {
    const guard = new SecurityGuard({
      repositoryRoot: root,
      executionId: 'test-execution',
      journal: new SecurityJournal(path.join(root, 'security.jsonl'))
    });
    const outside = path.join(path.dirname(root), 'outside.txt');
    const result = await guard.evaluate('write', {
      agent: 'test-agent',
      target: outside
    });
    assert.equal(result.decision, GUARD_DECISION.DENY);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('symbolic links pointing to protected resources are denied', async () => {
  const root = await createTempRepository();
  const alias = path.join(root, 'constitution-link');
  try {
    await symlink(path.join(root, 'TITAN_AI_CONSTITUTION.md'), alias, 'file');
  } catch (error) {
    await rm(root, { recursive: true, force: true });
    if (error.code === 'EPERM' || error.code === 'EACCES') return;
    throw error;
  }

  try {
    const guard = new SecurityGuard({
      repositoryRoot: root,
      executionId: 'test-execution',
      journal: new SecurityJournal(path.join(root, 'security.jsonl'))
    });
    const result = await guard.evaluate('overwrite', {
      agent: 'test-agent',
      target: alias
    });
    assert.equal(result.decision, GUARD_DECISION.DENY);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('an operation not authorized by the guard is denied', async () => {
  const root = await createTempRepository();
  try {
    const guard = new SecurityGuard({
      repositoryRoot: root,
      executionId: 'test-execution',
      journal: new SecurityJournal(path.join(root, 'security.jsonl'))
    });
    const result = await guard.evaluate('chmod', {
      agent: 'test-agent',
      target: 'allowed.txt'
    });
    assert.equal(result.decision, GUARD_DECISION.DENY);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('the executor cannot bypass Security Guard', async () => {
  const root = await createTempRepository();
  try {
    const executor = await createExecutor(root, path.join(root, 'security.jsonl'));
    await assert.rejects(executor.write('TITAN_AI_CONSTITUTION.md', 'bypass'), /protegee/i);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('a workflow operation requires external human approval', async () => {
  const root = await createTempRepository();
  try {
    const guard = new SecurityGuard({
      repositoryRoot: root,
      executionId: 'test-execution',
      journal: new SecurityJournal(path.join(root, 'security.jsonl'))
    });
    const result = await guard.evaluate('write', {
      agent: 'test-agent',
      target: '.github/workflows/test.yml'
    });
    assert.equal(result.decision, GUARD_DECISION.REQUIRES_APPROVAL);
  } finally {
    await rm(root, { recursive: true, force: true });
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
