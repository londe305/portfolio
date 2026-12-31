import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';

const execFileAsync = promisify(execFile);

export class GitManager {
  constructor(repositoryRoot) {
    if (!repositoryRoot) throw new TypeError('repositoryRoot est requis.');
    this.repositoryRoot = path.resolve(repositoryRoot);
  }

  async run(args, options = {}) {
    const { stdout, stderr } = await execFileAsync('git', args, {
      cwd: this.repositoryRoot,
      ...options
    });
    return { stdout: stdout.trim(), stderr: stderr.trim() };
  }

  async status() {
    const { stdout } = await this.run(['status', '--porcelain=v1']);
    return stdout
      ? stdout.split(/\r?\n/).filter(Boolean).map(line => ({
        indexStatus: line.slice(0, 1),
        workTreeStatus: line.slice(1, 2),
        file: line.slice(3)
      }))
      : [];
  }

  async branch() {
    return (await this.run(['symbolic-ref', '--short', 'HEAD'])).stdout;
  }

  async createBranch(identifier) {
    const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const safeIdentifier = String(identifier)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'fix';
    const branchName = `titan/auto-fix-${date}-${safeIdentifier}`;
    const status = await this.status();
    if (status.length) {
      throw new Error('Le depot contient des modifications non commitées; elles seront préservées.');
    }
    const current = await this.branch();
    if (current === 'main' || current === 'master') {
      await this.run(['checkout', '-b', branchName]);
    } else {
      throw new Error(`La branche active ${current} n'est pas main/master.`);
    }
    return branchName;
  }

  async diff(files = []) {
    const args = ['diff', '--', ...files];
    return (await this.run(args)).stdout;
  }

  async commit(message, files = []) {
    await this.run(['add', '--', ...files]);
    const status = await this.status();
    if (!status.length) throw new Error('Aucune modification à committer.');
    await this.run(['commit', '-m', message]);
  }

  async restoreGeneratedFiles(files) {
    if (!files.length) return;
    await this.run(['restore', '--', ...files]);
  }

  async mergeBase() {
    return (await this.run(['rev-parse', 'HEAD'])).stdout;
  }
}
