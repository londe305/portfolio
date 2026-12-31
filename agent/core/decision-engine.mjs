export const DECISION_LEVEL = Object.freeze({
  LOW: 'LOW',
  MEDIUM: 'MEDIUM',
  HIGH: 'HIGH',
  CRITICAL: 'CRITICAL'
});

export function classifyDecision({
  severity = 'LOW',
  impact = 'LOW',
  urgency = 'LOW',
  regressionRisk = 'LOW',
  difficulty = 'LOW',
  securitySensitive = false
} = {}) {
  const rank = { LOW: 0, MEDIUM: 1, HIGH: 2, CRITICAL: 3 };
  const values = [severity, impact, urgency, regressionRisk, difficulty].map(value => rank[value] ?? 0);
  const max = Math.max(...values);
  if (securitySensitive || max >= 3) return DECISION_LEVEL.CRITICAL;
  if (max >= 2) return DECISION_LEVEL.HIGH;
  if (max >= 1) return DECISION_LEVEL.MEDIUM;
  return DECISION_LEVEL.LOW;
}
