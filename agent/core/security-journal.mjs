import { mkdir, appendFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export class SecurityJournal {
  constructor(journalPath = process.env.TITAN_SECURITY_LOG || path.join(os.tmpdir(), 'titan-ai', 'security.jsonl')) {
    const normalized = path.resolve(journalPath);
    const publicDataPath = path.resolve(process.cwd(), 'data');
    if (normalized === publicDataPath || normalized.startsWith(`${publicDataPath}${path.sep}`)) {
      throw new Error('Le journal de securite ne peut pas etre publie dans data/.');
    }
    this.journalPath = journalPath;
  }

  async write(entry) {
    await mkdir(path.dirname(this.journalPath), { recursive: true });
    await appendFile(this.journalPath, `${JSON.stringify(entry)}\n`, 'utf8');
  }
}
