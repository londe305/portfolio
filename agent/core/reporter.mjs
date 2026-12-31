export class Reporter {
  constructor({ executionId, startedAt = Date.now() } = {}) {
    this.executionId = executionId || crypto.randomUUID();
    this.startedAt = startedAt;
  }

  publish({
    mission,
    agents = [],
    issues = [],
    risk = 'LOW',
    recommendations = [],
    proposedActions = [],
    tests = [],
    result = 'completed',
    usage = null,
    healthScore = null,
    agentResults = []
  } = {}) {
    return {
      executionId: this.executionId,
      date: new Date().toISOString(),
      mission,
      agents,
      issues,
      risk,
      recommendations,
      actions: proposedActions,
      tests,
      result,
      durationMs: Date.now() - this.startedAt,
      usage,
      healthScore,
      agentResults
    };
  }
}
