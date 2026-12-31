import { access, mkdir, writeFile, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { SecurityGuard } from './security-guard.mjs';
import { SecurityJournal } from './security-journal.mjs';

const execFileAsync = promisify(execFile);

async function getCurrentBranch(repositoryRoot) {
  const { stdout } = await execFileAsync('git', ['symbolic-ref', '--short', 'HEAD'], {
    cwd: repositoryRoot
  });
  return stdout.trim();
}

export class Executor {
  constructor({
    repositoryRoot,
    branchName,
    agentName = 'executor',
    executionId = null,
    guard = null,
    journal = null
  }) {
    if (!repositoryRoot) throw new TypeError('repositoryRoot est requis.');
    if (!branchName) throw new TypeError('branchName est requis.');
    this.repositoryRoot = path.resolve(repositoryRoot);
    this.branchName = branchName;
    this.agentName = agentName;
    this.executionId = executionId;
    this.journal = journal || new SecurityJournal();
    this.guard = guard || new SecurityGuard({
      repositoryRoot: this.repositoryRoot,
      executionId: this.executionId,
      journal: this.journal
    });
  }

  async assertDedicatedBranch() {
    const branch = await getCurrentBranch(this.repositoryRoot);
    if (branch === 'main' || branch === 'master' || branch !== this.branchName) {
      throw new Error(`Ecriture refusee hors branche dediee: ${branch}.`);
    }
  }

  setBranchName(branchName) {
    if (!branchName) throw new TypeError('branchName est requis.');
    this.branchName = branchName;
  }

  async #prepare(operation, target, destination = undefined) {
    await this.assertDedicatedBranch();
    return this.guard.assertAllowed(operation, {
      target,
      destination,
      agent: this.agentName,
      executionId: this.executionId
    });
  }

  async create(target, content = '', options = {}) {
    await this.#prepare('create', target);
    const absolute = path.resolve(this.repositoryRoot, target);
    await mkdir(path.dirname(absolute), { recursive: true });
    await writeFile(absolute, content, { encoding: 'utf8', flag: 'wx', ...options });
  }

  async write(target, content = '', options = {}) {
    await this.#prepare('write', target);
    const absolute = path.resolve(this.repositoryRoot, target);
    await mkdir(path.dirname(absolute), { recursive: true });
    await writeFile(absolute, content, { encoding: 'utf8', flag: 'w', ...options });
  }

  async overwrite(target, content = '', options = {}) {
    await this.#prepare('overwrite', target);
    const absolute = path.resolve(this.repositoryRoot, target);
    await writeFile(absolute, content, { encoding: 'utf8', flag: 'w', ...options });
  }

  async delete(target) {
    await this.#prepare('delete', target);
    await rm(path.resolve(this.repositoryRoot, target), { recursive: true, force: false });
  }

  async rename(source, destination) {
    await this.#prepare('rename', source, destination);
    await rename(path.resolve(this.repositoryRoot, source), path.resolve(this.repositoryRoot, destination));
  }

  async move(source, destination) {
    await this.#prepare('move', source, destination);
    await rename(path.resolve(this.repositoryRoot, source), path.resolve(this.repositoryRoot, destination));
  }

  async exists(target) {
    try {
      await access(path.resolve(this.repositoryRoot, target));
      return true;
    } catch {
      return false;
    }
  }
}
