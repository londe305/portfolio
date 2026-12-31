import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

export class Memory {
  constructor(filePath) {
    this.filePath = filePath;
  }

  async load() {
    try {
      return JSON.parse(await readFile(this.filePath, 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') return [];
      throw error;
    }
  }

  async append(entry) {
    const memory = await this.load();
    memory.push(entry);
    await mkdir(path.dirname(this.filePath), { recursive: true });
    await writeFile(this.filePath, `${JSON.stringify(memory, null, 2)}\n`, 'utf8');
  }
}
