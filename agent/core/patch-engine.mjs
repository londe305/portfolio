import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';

function hash(content) {
  return createHash('sha256').update(content).digest('hex');
}

export class PatchEngine {
  constructor({ repositoryRoot, executor }) {
    if (!repositoryRoot) throw new TypeError('repositoryRoot est requis.');
    if (!executor) throw new TypeError('executor est requis.');
    this.repositoryRoot = path.resolve(repositoryRoot);
    this.executor = executor;
  }

  async generatePatch({ file, oldText, newText, description = 'Correction TITAN' }) {
    if (!file || typeof oldText !== 'string' || typeof newText !== 'string') {
      throw new TypeError('Patch incomplet.');
    }
    const absolute = path.join(this.repositoryRoot, file);
    const before = await readFile(absolute, 'utf8');
    const occurrences = before.split(oldText).length - 1;
    if (oldText.length === 0 || occurrences !== 1) {
      throw new Error(`Contexte de patch ambigu pour ${file}.`);
    }
    const after = before.replace(oldText, newText);
    return {
      file,
      description,
      oldText,
      newText,
      before,
      after,
      beforeHash: hash(before),
      afterHash: hash(after)
    };
  }

  async applyPatch(patch) {
    const absolute = path.join(this.repositoryRoot, patch.file);
    const current = await readFile(absolute, 'utf8');
    if (hash(current) !== patch.beforeHash) throw new Error('Le fichier a changé depuis la génération du patch.');
    const occurrences = current.split(patch.oldText).length - 1;
    if (occurrences !== 1) throw new Error('Le contexte attendu n est plus unique.');
    const after = current.replace(patch.oldText, patch.newText);
    if (hash(after) !== patch.afterHash) throw new Error('Le contenu après patch ne correspond pas au patch validé.');
    await this.executor.overwrite(patch.file, after);
    return {
      file: patch.file,
      beforeHash: patch.beforeHash,
      afterHash: patch.afterHash,
      applied: true
    };
  }

  async rollbackPatch(patch) {
    await this.executor.overwrite(patch.file, patch.before);
  }
}
