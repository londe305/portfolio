import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createAgentContext } from '../core/constitution-loader.mjs';
import { createIssue, createResult, validateResult, lineNumber } from '../core/specialist-result.mjs';
import { fileExists, walkFiles } from '../core/repository-audit.mjs';

export const seoAgent = {
  name: 'seo',
  description: 'Analyse déterministe des métadonnées, titres, sitemap, robots, liens et images.',
  async prepareContext({ constitution, securityGuard, executionId, repositoryRoot = process.cwd() } = {}) {
    const context = await createAgentContext(this.name, constitution, securityGuard, executionId);
    return { ...context, repositoryRoot: path.resolve(repositoryRoot) };
  },
  async analyze(context = {}) {
    const root = context.repositoryRoot || process.cwd();
    const issues = [];
    const filesAnalyzed = [];
    const indexPath = path.join(root, 'index.html');
    const indexContent = await readFile(indexPath, 'utf8');
    filesAnalyzed.push('index.html');

    const checks = [
      { name: 'title', regex: /<title[^>]*>[^<]+<\/title>/i, severity: 'HIGH' },
      { name: 'meta description', regex: /<meta\s+[^>]*name=["']description["']/i, severity: 'HIGH' },
      { name: 'balise lang', regex: /<html[^>]*lang=["'][^"']+["']/i, severity: 'MEDIUM' },
      { name: 'Open Graph', regex: /<meta\s+[^>]*property=["']og:/i, severity: 'LOW' }
    ];
    for (const check of checks) {
      if (!check.regex.test(indexContent)) {
        issues.push(createIssue({
          id: `seo-${check.name.replace(/\s+/g, '-')}`,
          agent: this.name,
          file: 'index.html',
          description: `${check.name} absent ou invalide.`,
          evidence: `Aucune correspondance pour ${check.name}.`,
          severity: check.severity,
          impact: check.severity,
          recommendation: `Ajouter ou corriger ${check.name}.`,
          confidence: 1
        }));
      }
    }

    const htmlFiles = await walkFiles(root, path.join(root, 'components'), file => file.endsWith('.html'));
    for (const file of htmlFiles) {
      const relative = path.relative(root, file).replace(/\\/g, '/');
      filesAnalyzed.push(relative);
      const content = await readFile(file, 'utf8');
      const images = [...content.matchAll(/<img\b[^>]*>/gi)];
      for (const match of images) {
        if (!/\balt\s*=/.test(match[0])) {
          issues.push(createIssue({
            id: `seo-alt-${relative}-${lineNumber(content, match[0])}`,
            agent: this.name,
            file: relative,
            line: lineNumber(content, match[0]),
            description: 'Image sans attribut alt.',
            evidence: match[0],
            severity: 'MEDIUM',
            impact: 'MEDIUM',
            recommendation: 'Ajouter un texte alternatif pertinent.',
            confidence: 1
          }));
        }
      }
    }

    const h1Count = (indexContent.match(/<h1\b/gi) || []).length +
      (await Promise.all(htmlFiles.map(async file => (await readFile(file, 'utf8')).match(/<h1\b/gi)?.length || 0)))
        .reduce((sum, count) => sum + count, 0);
    if (h1Count === 0) {
      issues.push(createIssue({
        id: 'seo-h1-missing',
        agent: this.name,
        file: 'index.html',
        description: 'Aucun H1 détecté dans les composants chargés.',
        evidence: 'Aucune balise h1.',
        severity: 'MEDIUM',
        impact: 'MEDIUM',
        recommendation: 'Conserver un titre H1 principal dans le contenu injecté.',
        confidence: 0.9
      }));
    }

    for (const required of ['robots.txt', 'sitemap.xml']) {
      if (!await fileExists(root, required)) {
        issues.push(createIssue({
          id: `seo-${required}`,
          agent: this.name,
          file: required,
          description: `${required} absent.`,
          evidence: `${required} introuvable.`,
          severity: 'LOW',
          impact: 'LOW',
          recommendation: `Créer ${required} si le déploiement doit l'exposer.`,
          confidence: 1
        }));
      } else {
        filesAnalyzed.push(required);
      }
    }

    return validateResult(createResult({
      agent: this.name,
      issues,
      recommendations: issues.length
        ? ['Corriger les métadonnées et l accessibilité vérifiables sans inventer de contenu.']
        : ['Aucun problème SEO déterministe détecté.'],
      filesAnalyzed,
      metrics: { h1Count, htmlFiles: htmlFiles.length, issues: issues.length }
    }));
  },
  validateResult
};
