import { requireChangedRows } from './operation-result.mjs';

export class D1Service {
  constructor(database) {
    this.database = database;
  }

  async status() {
    if (!this.database) return { configured: false };
    const [executions, corrections, findings, pullRequests, latestReport] = await Promise.all([
      this.database.prepare('SELECT COUNT(*) AS count FROM executions').first(),
      this.database.prepare('SELECT COUNT(*) AS count FROM corrections').first(),
      this.database.prepare('SELECT COUNT(*) AS count FROM findings').first(),
      this.database.prepare('SELECT COUNT(*) AS count FROM pull_requests').first(),
      this.database.prepare('SELECT score FROM reports ORDER BY created_at DESC LIMIT 1').first()
    ]);
    return {
      configured: true,
      executionsCount: executions?.count || 0,
      correctionsCount: corrections?.count || 0,
      issuesCount: findings?.count || 0,
      pullRequestsCount: pullRequests?.count || 0,
      healthScore: latestReport?.score ?? null
    };
  }

  async listAgents() {
    if (!this.database) return [];
    const result = await this.database.prepare(
      'SELECT * FROM agents ORDER BY started_at DESC LIMIT 6'
    ).all();
    return result.results || [];
  }

  async listReports() {
    if (!this.database) return [];
    const result = await this.database.prepare(
      'SELECT id, execution_id, score, result, created_at FROM reports ORDER BY created_at DESC LIMIT 50'
    ).all();
    return result.results || [];
  }

  async getReport(id) {
    if (!this.database) return null;
    return this.database.prepare('SELECT * FROM reports WHERE id = ?').bind(id).first();
  }

  async listCorrections() {
    if (!this.database) return [];
    const result = await this.database.prepare(
      'SELECT * FROM corrections ORDER BY created_at DESC LIMIT 100'
    ).all();
    return result.results || [];
  }

  async listPullRequests() {
    if (!this.database) return [];
    const result = await this.database.prepare(
      'SELECT * FROM pull_requests ORDER BY created_at DESC LIMIT 100'
    ).all();
    return result.results || [];
  }

  async createExecution(id, mode, requestedBy) {
    if (!this.database) throw new Error('D1 non configuré.');
    const validMode = mode === 'audit' || mode === 'diagnostic' || mode === 'dry-run-fix';
    if (!validMode) {
      const error = new Error('Mode d\'exécution invalide.');
      error.status = 400;
      throw error;
    }
    try {
      await this.database.prepare(
        `INSERT INTO executions (id, mode, status, requested_by, started_at)
         VALUES (?, ?, 'queued', ?, ?)`
      ).bind(id, mode, requestedBy, new Date().toISOString()).run();
    } catch (error) {
      if (/UNIQUE|duplicate/i.test(error.message)) {
        const duplicate = new Error('Execution déjà existante.');
        duplicate.status = 409;
        throw duplicate;
      }
      throw error;
    }
  }

  async decideApproval(id, action, actor, body) {
    if (!this.database) throw new Error('D1 non configuré.');
    if (!['approve', 'reject'].includes(action)) {
      const error = new Error('Action d\'approbation invalide.');
      error.status = 400;
      throw error;
    }
    const now = new Date().toISOString();
    const approval = await this.database.prepare(
      `SELECT a.*, c.execution_id
       FROM approvals a
       JOIN corrections c ON c.id = a.correction_id
       WHERE a.id = ?`
    ).bind(id).first();
    if (!approval) {
      const error = new Error('Approbation inexistante.');
      error.status = 404;
      throw error;
    }
    if (approval.status !== 'pending') {
      const error = new Error('Approbation déjà traitée.');
      error.status = 409;
      throw error;
    }
    if (approval.diff_hash !== body.diffHash) {
      const error = new Error('Le diff a changé depuis la proposition.');
      error.status = 409;
      throw error;
    }
    if (approval.requested_by && approval.requested_by !== actor) {
      const error = new Error('Utilisateur non autorisé pour cette approbation.');
      error.status = 403;
      throw error;
    }
    if (new Date(approval.expires_at).getTime() <= Date.now()) {
      const expiredStatements = [
        this.database.prepare(
        `UPDATE approvals
         SET status = 'expired', decided_at = ?
         WHERE id = ? AND status = 'pending'`
        ).bind(now, id),
        this.database.prepare(
          `INSERT INTO audit_log (execution_id, actor, action, target, result, reason, created_at)
           VALUES (?, ?, 'expire-approval', ?, 'expired', 'expiration', ?)`
        ).bind(approval.execution_id, actor, id, now)
      ];
      const expiredResults = await this.database.batch(expiredStatements);
      requireChangedRows(expiredResults[0], 'expiration approval');
      requireChangedRows(expiredResults[1], 'expiration audit');
      const error = new Error('Approbation expirée.');
      error.status = 410;
      throw error;
    }
    const status = action === 'approve' ? 'approved' : 'rejected';
    const statements = [
      this.database.prepare(
        `UPDATE approvals
         SET status = ?, approved_by = ?, decided_at = ?
         WHERE id = ? AND status = 'pending' AND diff_hash = ?`
      ).bind(status, actor, now, id, body.diffHash),
      this.database.prepare(
        'UPDATE corrections SET status = ?, updated_at = ? WHERE id = ?'
      ).bind(status === 'approved' ? 'approved' : 'rejected', now, approval.correction_id),
      this.database.prepare(
        `INSERT INTO audit_log (execution_id, actor, action, target, result, reason, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        approval.execution_id,
        actor,
        status === 'approved' ? 'approve-correction' : 'reject-correction',
        approval.correction_id,
        status,
        null,
        now
      )
    ];
    const results = await this.database.batch(statements);
    requireChangedRows(results[0], 'approval consumption');
    requireChangedRows(results[1], 'correction update');
    requireChangedRows(results[2], 'approval audit');
    return { id, status };
  }
}
