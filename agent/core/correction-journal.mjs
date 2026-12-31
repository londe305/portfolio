import { mkdir, appendFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export class CorrectionJournal {
  constructor(journalPath = process.env.TITAN_CORRECTION_LOG ||
    path.join(os.tmpdir(), 'titan-ai', 'corrections.jsonl')) {
    const publicDataPath = path.resolve(process.cwd(), 'data');
    const resolved = path.resolve(journalPath);
    if (resolved === publicDataPath || resolved.startsWith(`${publicDataPath}${path.sep}`)) {
      throw new Error('Le journal de corrections ne peut pas etre publie dans data/.');
    }
    this.journalPath = resolved;
  }

  async write(entry) {
    await mkdir(path.dirname(this.journalPath), { recursive: true });
    await appendFile(this.journalPath, `${JSON.stringify(entry)}\n`, 'utf8');
  }
}
