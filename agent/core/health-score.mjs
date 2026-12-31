export const HEALTH_WEIGHTS = Object.freeze({
  code: 20,
  design: 15,
  security: 25,
  seo: 10,
  cyberwatch: 15,
  language: 15
});

const SEVERITY_PENALTIES = Object.freeze({
  LOW: 1,
  MEDIUM: 3,
  HIGH: 8,
  CRITICAL: 20
});

export function calculateHealthScore(results) {
  const byAgent = new Map(results.map(result => [result.agent, result]));
  let score = 0;
  let totalWeight = 0;
  const details = {};

  for (const [agent, weight] of Object.entries(HEALTH_WEIGHTS)) {
    const result = byAgent.get(agent);
    if (!result) {
      details[agent] = { status: 'not_executed', score: null, weight };
      continue;
    }
    totalWeight += weight;
    if (result.status === 'failed') {
      details[agent] = { status: 'failed', score: 0, weight };
      continue;
    }
    const penalty = result.issues.reduce((sum, issue) =>
      sum + (SEVERITY_PENALTIES[issue.severity] || 0), 0);
    const agentScore = Math.max(0, 100 - Math.min(100, penalty));
    score += agentScore * weight;
    details[agent] = { status: result.status, score: agentScore, weight, penalty };
  }

  return {
    score: totalWeight ? Math.round(score / totalWeight) : 0,
    details,
    calculatedFrom: [...byAgent.keys()]
  };
}
