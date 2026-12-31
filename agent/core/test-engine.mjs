import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export class TestEngine {
  constructor(repositoryRoot) {
    this.repositoryRoot = path.resolve(repositoryRoot);
  }

  async runCommand(command, args) {
    try {
      const { stdout, stderr } = await execFileAsync(command, args, {
        cwd: this.repositoryRoot,
        maxBuffer: 10 * 1024 * 1024
      });
      return { passed: true, command: [command, ...args], stdout: stdout.trim(), stderr: stderr.trim() };
    } catch (error) {
      return {
        passed: false,
        command: [command, ...args],
        stdout: error.stdout?.toString().trim() || '',
        stderr: error.stderr?.toString().trim() || error.message
      };
    }
  }

  async runNodeChecks(files = []) {
    const jsFiles = files.filter(file => /\.(?:js|mjs)$/.test(file));
    const results = [];
    for (const file of jsFiles) results.push(await this.runCommand(process.execPath, ['--check', file]));
    return results;
  }

  async runJSONChecks(files = []) {
    const results = [];
    for (const file of files.filter(file => file.endsWith('.json'))) {
      try {
        JSON.parse((await readFile(path.join(this.repositoryRoot, file), 'utf8')).replace(/^\uFEFF/, ''));
        results.push({ passed: true, file });
      } catch (error) {
        results.push({ passed: false, file, stderr: error.message });
      }
    }
    return results;
  }

  async runHTMLChecks(files = []) {
    const results = [];
    for (const file of files.filter(file => file.endsWith('.html'))) {
      const content = await readFile(path.join(this.repositoryRoot, file), 'utf8');
      const hasHtmlFragment = !/<html\b/i.test(content) || /<!DOCTYPE/i.test(content);
      results.push({
        passed: hasHtmlFragment,
        file,
        stderr: hasHtmlFragment ? '' : 'Fragment HTML contenant une structure document interdite.'
      });
    }
    return results;
  }

  async runAll({ files = [] } = {}) {
    const checks = [
      ...(await this.runNodeChecks(files)),
      ...(await this.runJSONChecks(files)),
      ...(await this.runHTMLChecks(files)),
      await this.runCommand(process.execPath, ['--test']),
      await this.runCommand('git', ['diff', '--check'])
    ];
    return {
      passed: checks.every(check => check.passed),
      checks
    };
  }
}
