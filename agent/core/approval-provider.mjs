import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

export class FileApprovalProvider {
  constructor(storePath = process.env.TITAN_APPROVAL_STORE ||
    path.join(os.tmpdir(), 'titan-ai', 'approvals.json')) {
    this.storePath = storePath;
  }

  async load() {
    try {
      const content = await readFile(this.storePath, 'utf8');
      return JSON.parse(content);
    } catch (error) {
      if (error.code === 'ENOENT') return [];
      throw error;
    }
  }

  async save(entries) {
    await mkdir(path.dirname(this.storePath), { recursive: true });
    await writeFile(this.storePath, `${JSON.stringify(entries, null, 2)}\n`, 'utf8');
  }

  async request({ correctionId, diffHash, risk, expiresAt }) {
    const entries = await this.load();
    const record = {
      correctionId,
      diffHash,
      risk,
      status: 'pending',
      expiresAt,
      requestedAt: new Date().toISOString()
    };
    entries.push(record);
    await this.save(entries);
    return record;
  }

  async approve({ correctionId, diffHash, approvedBy, expiresAt }) {
    const entries = await this.load();
    const record = entries.find(entry =>
      entry.correctionId === correctionId && entry.diffHash === diffHash);
    if (!record) return false;
    if (record.status !== 'pending') return false;
    record.status = 'approved';
    record.approvedBy = approvedBy;
    record.approvedAt = new Date().toISOString();
    record.expiresAt = expiresAt;
    await this.save(entries);
    return true;
  }

  async isApproved({ correctionId, diffHash }) {
    const entries = await this.load();
    const record = entries.find(entry =>
      entry.correctionId === correctionId &&
      entry.diffHash === diffHash &&
      entry.status === 'approved');
    return Boolean(record && (!record.expiresAt || new Date(record.expiresAt).getTime() > Date.now()));
  }
}
