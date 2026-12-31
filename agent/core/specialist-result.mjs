import path from 'node:path';

export const ISSUE_SEVERITIES = new Set(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']);

export function createIssue({
  id,
  agent,
  file,
  line = null,
  description,
  evidence,
  severity = 'LOW',
  impact = 'LOW',
  recommendation,
  confidence = 1
}) {
  return {
    id,
    agent,
    file: file ? normalizeFile(file) : null,
    line,
    description,
    evidence,
    severity,
    impact,
    recommendation,
    confidence
  };
}

export function createResult({
  agent,
  status = 'completed',
  issues = [],
  recommendations = [],
  filesAnalyzed = [],
  metrics = {},
  errors = []
}) {
  return {
    agent,
    status,
    issues,
    recommendations,
    filesAnalyzed: [...new Set(filesAnalyzed.map(normalizeFile))],
    metrics,
    errors
  };
}

export function validateResult(result) {
  if (!result || typeof result !== 'object') throw new Error('Résultat de spécialiste invalide.');
  if (!result.agent || !['completed', 'partial', 'failed'].includes(result.status)) {
    throw new Error('Statut de spécialiste invalide.');
  }
  if (!Array.isArray(result.issues) || !Array.isArray(result.recommendations) ||
      !Array.isArray(result.filesAnalyzed) || !Array.isArray(result.errors)) {
    throw new Error('Collections de résultat invalides.');
  }
  for (const issue of result.issues) {
    if (!issue.id || !issue.agent || !issue.description || !issue.evidence ||
        !issue.recommendation || !ISSUE_SEVERITIES.has(issue.severity)) {
      throw new Error(`Problème invalide pour ${result.agent}.`);
    }
  }
  return result;
}

export function normalizeFile(file) {
  return file.replace(/\\/g, '/').replace(/^\.?\//, '');
}

export function lineNumber(content, needle) {
  const index = content.indexOf(needle);
  if (index < 0) return null;
  return content.slice(0, index).split(/\r?\n/).length;
}

export async function readTextFile(readFile, file, root) {
  return readFile(path.join(root, file), 'utf8');
}
