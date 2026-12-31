import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createAgentContext } from '../core/constitution-loader.mjs';
import { createIssue, createResult, validateResult, lineNumber } from '../core/specialist-result.mjs';
import { walkFiles } from '../core/repository-audit.mjs';

const SECRET_PATTERNS = [
  { name: 'OpenAI key', regex: /\bsk-[A-Za-z0-9_-]{20,}\b/g },
  { name: 'GitHub token', regex: /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g },
  { name: 'Private key', regex: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g }
];

export const securityAgent = {
  name: 'security',
  description: 'Analyse statique des secrets, XSS, scripts externes et permissions GitHub Actions.',
  async prepareContext({ constitution, securityGuard, executionId, repositoryRoot = process.cwd() } = {}) {
    const context = await createAgentContext(this.name, constitution, securityGuard, executionId);
    return { ...context, repositoryRoot: path.resolve(repositoryRoot) };
  },
  async analyze(context = {}) {
    const root = context.repositoryRoot || process.cwd();
    const issues = [];
    const filesAnalyzed = [];
    const files = await walkFiles(root, root, file =>
      /\.(?:html|js|mjs|json|ya?ml|env|md)$/.test(file) &&
      !file.includes('node_modules') &&
      !file.includes('.git'));

    for (const file of files) {
      const relative = path.relative(root, file).replace(/\\/g, '/');
      filesAnalyzed.push(relative);
      const content = await readFile(file, 'utf8');
      for (const pattern of SECRET_PATTERNS) {
        const match = pattern.regex.exec(content);
        if (match) {
          issues.push(createIssue({
            id: `security-secret-${relative}-${pattern.name}`,
            agent: this.name,
            file: relative,
            line: lineNumber(content, match[0]),
            description: `Valeur ressemblant à un secret ${pattern.name} détectée.`,
            evidence: `${pattern.name} détecté; valeur masquée.`,
            severity: 'CRITICAL',
            impact: 'CRITICAL',
            recommendation: 'Retirer immédiatement la valeur, la révoquer et utiliser un secret externe.',
            confidence: 0.95
          }));
        }
      }

      if (/\.(?:js|mjs|html)$/.test(relative)) {
        const inner = [...content.matchAll(/\.innerHTML\s*=/g)];
        for (const match of inner) {
          issues.push(createIssue({
            id: `security-innerhtml-${relative}-${lineNumber(content, match[0])}`,
            agent: this.name,
            file: relative,
            line: lineNumber(content, match[0]),
            description: 'Utilisation de innerHTML détectée.',
            evidence: match[0],
            severity: 'MEDIUM',
            impact: 'MEDIUM',
            recommendation: 'Vérifier que la source est fiable et préférer textContent ou DOM sécurisé.',
            confidence: 0.7
          }));
        }
      }

      if (relative.endsWith('.html') || relative.endsWith('.js') || relative.endsWith('.mjs')) {
        const external = [...content.matchAll(/(?:src|href)=["'](https:\/\/[^"']+)["']/gi)];
        for (const match of external) {
          if (/cdnjs\.cloudflare\.com|fonts\.googleapis\.com|fonts\.gstatic\.com/i.test(match[1])) {
            issues.push(createIssue({
              id: `security-external-${relative}-${match[1]}`,
              agent: this.name,
              file: relative,
              description: 'Ressource externe chargée sans contrôle local.',
              evidence: match[1],
              severity: 'LOW',
              impact: 'LOW',
              recommendation: 'Documenter la dépendance externe ou héberger/épurer la ressource.',
              confidence: 0.8
            }));
          }
        }
      }

      if (/\.github\/workflows\/.+\.ya?ml$/.test(relative)) {
        if (/permissions:\s*contents:\s*write/i.test(content)) {
          issues.push(createIssue({
            id: `security-workflow-write-${relative}`,
            agent: this.name,
            file: relative,
            description: 'Workflow déclaré avec permission contents: write.',
            evidence: 'permissions: contents: write',
            severity: 'HIGH',
            impact: 'HIGH',
            recommendation: 'Limiter au besoin strict et utiliser une permission séparée pour les workflows de correction.',
            confidence: 1
          }));
        }
      }
    }

    return validateResult(createResult({
      agent: this.name,
      issues,
      recommendations: issues.length
        ? ['Examiner chaque résultat confirmé, puis corriger sans exposer les valeurs sensibles.']
        : ['Aucun indicateur statique de secret ou vulnérabilité évidente détecté.'],
      filesAnalyzed,
      metrics: { files: filesAnalyzed.length, issues: issues.length }
    }));
  },
  validateResult
};
