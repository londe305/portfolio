import { PatchEngine } from './patch-engine.mjs';
import { DECISION_LEVEL } from './decision-engine.mjs';

export class CorrectionEngine {
  constructor({
    repositoryRoot,
    executor,
    gitManager,
    testEngine,
    pullRequestManager = null,
    approvalProvider = null,
    dryRun = false,
    journal = null
  }) {
    this.repositoryRoot = repositoryRoot;
    this.executor = executor;
    this.gitManager = gitManager;
    this.testEngine = testEngine;
    this.pullRequestManager = pullRequestManager;
    this.approvalProvider = approvalProvider;
    this.dryRun = dryRun;
    this.journal = journal;
    this.patchEngine = executor
      ? new PatchEngine({ repositoryRoot, executor })
      : null;
  }

  determineRisk(issue) {
    if (issue.severity === 'CRITICAL' || issue.agent === 'security' && issue.file?.startsWith('.github/workflows')) {
      return DECISION_LEVEL.CRITICAL;
    }
    if (issue.agent === 'security' || issue.file === 'js/main.js' ||
        issue.file === 'js/navigation.js' || issue.file?.startsWith('scripts/cyberveille/')) {
      return DECISION_LEVEL.HIGH;
    }
    if (issue.agent === 'code' || issue.agent === 'language' || issue.agent === 'seo') {
      return DECISION_LEVEL.MEDIUM;
    }
    return DECISION_LEVEL.LOW;
  }

  async propose(issue, patch) {
    const risk = this.determineRisk(issue);
    const correction = {
      id: `corr-${Date.now()}-${issue.id}`,
      issue,
      patch,
      risk,
      status: 'proposed'
    };
    await this.#record(correction);
    return correction;
  }

  async apply(correction) {
    if (correction.risk === DECISION_LEVEL.CRITICAL) {
      throw new Error('Correction CRITICAL interdite.');
    }
    if (this.dryRun) return { ...correction, status: 'dry-run' };
    if (!this.patchEngine) throw new Error('Patch Engine non initialisé.');
    if (correction.risk === DECISION_LEVEL.HIGH) {
      const approved = await this.approvalProvider?.isApproved({
        correctionId: correction.id,
        diffHash: correction.patch.afterHash
      });
      if (!approved) throw new Error('Validation humaine requise pour cette correction.');
    }

    const branch = await this.gitManager.createBranch(correction.issue.id);
    if (this.executor?.setBranchName) this.executor.setBranchName(branch);
    try {
      const applied = await this.patchEngine.applyPatch(correction.patch);
      const tests = await this.testEngine.runAll({ files: [correction.patch.file] });
      if (!tests.passed) {
        await this.patchEngine.rollbackPatch(correction.patch);
        return { ...correction, branch, status: 'rejected', tests };
      }
      await this.gitManager.commit(`fix(titan): ${correction.issue.description}`, [correction.patch.file]);
      const pr = correction.risk === DECISION_LEVEL.MEDIUM
        ? await this.pullRequestManager?.prepare({
          branch,
          title: `fix(titan): ${correction.issue.description}`,
          issue: correction.issue,
          tests,
          risk: correction.risk
        })
        : null;
      const result = { ...correction, branch, status: 'applied', tests, pullRequest: pr };
      await this.#record(result);
      return result;
    } catch (error) {
      await this.patchEngine.rollbackPatch(correction.patch).catch(() => {});
      throw error;
    }
  }

  async #record(entry) {
    if (this.journal) await this.journal.write(entry);
  }
}
