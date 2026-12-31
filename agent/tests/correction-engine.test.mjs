import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import { PatchEngine } from '../core/patch-engine.mjs';
import { GitManager } from '../core/git-manager.mjs';
import { Executor } from '../core/executor.mjs';
import { TestEngine } from '../core/test-engine.mjs';
import { CorrectionEngine } from '../core/correction-engine.mjs';
import { FileApprovalProvider } from '../core/approval-provider.mjs';
import { PullRequestManager } from '../core/pull-request-manager.mjs';
import { SecurityGuard } from '../core/security-guard.mjs';
import { SecurityJournal } from '../core/security-journal.mjs';

const execFileAsync = promisify(execFile);

async function createTempRepository() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'titan-correction-'));
  await execFileAsync('git', ['init'], { cwd: root });
  await execFileAsync('git', ['checkout', '-b', 'main'], { cwd: root });
  await execFileAsync('git', ['config', 'user.name', 'TITAN Test'], { cwd: root });
  await execFileAsync('git', ['config', 'user.email', 'titan@example.invalid'], { cwd: root });
  await writeFile(path.join(root, 'sample.txt'), 'before\n');
  await execFileAsync('git', ['add', '.'], { cwd: root });
  await execFileAsync('git', ['commit', '-m', 'initial'], { cwd: root });
  return root;
}

async function createHarness(root, options = {}) {
  const journal = new SecurityJournal(path.join(root, 'security.jsonl'));
  const guard = new SecurityGuard({
    repositoryRoot: root,
    executionId: 'test',
    journal,
    approvalProvider: options.approvalProvider
  });
  const executor = new Executor({
    repositoryRoot: root,
    branchName: options.branchName || 'titan/auto-fix-test',
    agentName: 'test',
    guard,
    journal
  });
  const gitManager = new GitManager(root);
  const testEngine = options.testEngine || new TestEngine(root);
  const patchEngine = new PatchEngine({ repositoryRoot: root, executor });
  return { executor, guard, gitManager, testEngine, patchEngine };
}

test('patch engine generates and applies a targeted patch', async () => {
  const root = await createTempRepository();
  try {
    const harness = await createHarness(root);
    await execFileAsync('git', ['checkout', '-b', 'titan/auto-fix-test'], { cwd: root });
    const { patchEngine } = harness;
    const patch = await patchEngine.generatePatch({
      file: 'sample.txt',
      oldText: 'before',
      newText: 'after'
    });
    assert.equal(patch.beforeHash.length, 64);
    assert.equal(patch.afterHash.length, 64);
    const applied = await patchEngine.applyPatch(patch);
    assert.equal(applied.applied, true);
    assert.equal(await readFile(path.join(root, 'sample.txt'), 'utf8'), 'after\n');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('patch engine rejects an ambiguous patch', async () => {
  const root = await createTempRepository();
  try {
    await writeFile(path.join(root, 'sample.txt'), 'same\nsame\n');
    const { patchEngine } = await createHarness(root);
    await assert.rejects(patchEngine.generatePatch({
      file: 'sample.txt',
      oldText: 'same',
      newText: 'changed'
    }), /ambigu/i);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('patch engine rejects a protected file', async () => {
  const root = await createTempRepository();
  try {
    const { executor } = await createHarness(root);
    await execFileAsync('git', ['checkout', '-b', 'titan/auto-fix-test'], { cwd: root });
    await assert.rejects(executor.overwrite('TITAN_AI_CONSTITUTION.md', 'changed'), /protegee/i);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('patch engine rejects path traversal', async () => {
  const root = await createTempRepository();
  try {
    const { executor } = await createHarness(root);
    await execFileAsync('git', ['checkout', '-b', 'titan/auto-fix-test'], { cwd: root });
    await assert.rejects(executor.overwrite('../outside.txt', 'changed'), /traversal/i);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('GitManager creates a dedicated branch and preserves preexisting changes', async () => {
  const root = await createTempRepository();
  try {
    const git = new GitManager(root);
    const branch = await git.createBranch('sample');
    assert.match(branch, /^titan\/auto-fix-\d{8}-sample$/);
    assert.equal(await git.branch(), branch);

    await execFileAsync('git', ['checkout', 'main'], { cwd: root });
    await writeFile(path.join(root, 'sample.txt'), 'user change\n');
    await assert.rejects(git.createBranch('other'), /modifications non commitées/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('failed tests reject and rollback a correction', async () => {
  const root = await createTempRepository();
  try {
    const failingTests = { async runAll() { return { passed: false, checks: [] }; } };
    const harness = await createHarness(root, { testEngine: failingTests });
    const patch = await harness.patchEngine.generatePatch({
      file: 'sample.txt',
      oldText: 'before',
      newText: 'after'
    });
    const engine = new CorrectionEngine({
      repositoryRoot: root,
      executor: harness.executor,
      gitManager: harness.gitManager,
      testEngine: failingTests,
      dryRun: false
    });
    const correction = await engine.propose({
      id: 'test',
      agent: 'code',
      file: 'sample.txt',
      description: 'test',
      severity: 'LOW',
      impact: 'LOW',
      evidence: 'test',
      recommendation: 'test'
    }, patch);
    const result = await engine.apply(correction);
    assert.equal(result.status, 'rejected');
    assert.equal(await readFile(path.join(root, 'sample.txt'), 'utf8'), 'before\n');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('expired approval is not valid', async () => {
  const store = path.join(os.tmpdir(), `titan-approval-${Date.now()}.json`);
  const provider = new FileApprovalProvider(store);
  await provider.request({
    correctionId: 'corr',
    diffHash: 'hash',
    risk: 'HIGH',
    expiresAt: new Date(Date.now() - 1000).toISOString()
  });
  assert.equal(await provider.isApproved({
    correctionId: 'corr',
    diffHash: 'hash'
  }), false);
  await rm(store, { force: true });
});

test('approval is invalidated by a changed diff', async () => {
  const store = path.join(os.tmpdir(), `titan-approval-${Date.now()}.json`);
  const provider = new FileApprovalProvider(store);
  await provider.request({
    correctionId: 'corr',
    diffHash: 'hash-a',
    risk: 'HIGH',
    expiresAt: new Date(Date.now() + 60000).toISOString()
  });
  await provider.approve({
    correctionId: 'corr',
    diffHash: 'hash-a',
    approvedBy: 'human',
    expiresAt: new Date(Date.now() + 60000).toISOString()
  });
  assert.equal(await provider.isApproved({
    correctionId: 'corr',
    diffHash: 'hash-b'
  }), false);
  await rm(store, { force: true });
});

test('PullRequestManager prepares a sensitive-free description', () => {
  const manager = new PullRequestManager();
  const prepared = manager.prepare({
    branch: 'titan/auto-fix-test',
    title: 'fix(titan): test',
    issue: { description: 'problem', file: 'sample.txt' },
    tests: { passed: true },
    risk: 'MEDIUM'
  });
  assert.match(prepared.body, /sample\.txt/);
  assert.doesNotMatch(prepared.body, /OPENAI_API_KEY|GITHUB_TOKEN/);
});

test('PullRequestManager uses GitHub App token only', async () => {
  let request;
  const manager = new PullRequestManager({
    apiToken: 'app-token',
    repository: 'owner/repo',
    fetchImpl: async (url, options) => {
      request = { url, options };
      return { ok: true, json: async () => ({ number: 1 }) };
    }
  });
  const result = await manager.create({
    title: 'fix',
    head: 'titan/test',
    body: 'body'
  });
  assert.equal(result.number, 1);
  assert.match(request.options.headers.Authorization, /Bearer app-token/);
});

test('CRITICAL corrections are refused', async () => {
  const engine = new CorrectionEngine({
    repositoryRoot: os.tmpdir(),
    executor: null,
    gitManager: null,
    testEngine: null,
    dryRun: false
  });
  await assert.rejects(engine.apply({
    id: 'critical',
    risk: 'CRITICAL',
    patch: {},
    issue: {}
  }), /CRITICAL/);
});

test('dry-run never writes', async () => {
  const root = await createTempRepository();
  try {
    const before = await readFile(path.join(root, 'sample.txt'), 'utf8');
    const engine = new CorrectionEngine({
      repositoryRoot: root,
      executor: null,
      gitManager: null,
      testEngine: null,
      dryRun: true
    });
    const result = await engine.apply({
      id: 'dry',
      risk: 'LOW',
      patch: {},
      issue: {}
    });
    assert.equal(result.status, 'dry-run');
    assert.equal(await readFile(path.join(root, 'sample.txt'), 'utf8'), before);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
