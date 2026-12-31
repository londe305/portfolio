import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createAgentContext } from '../core/constitution-loader.mjs';
import { createIssue, createResult, validateResult } from '../core/specialist-result.mjs';
import { fileExists } from '../core/repository-audit.mjs';

const RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

async function readJSON(file) {
  const content = await readFile(file, 'utf8');
  return JSON.parse(content.replace(/^\uFEFF/, ''));
}

export const cyberwatchAgent = {
  name: 'cyberwatch',
  description: 'Audit déterministe de la collecte Cyberveille, des métadonnées et du flux statique.',
  async prepareContext({ constitution, securityGuard, executionId, repositoryRoot = process.cwd() } = {}) {
    const context = await createAgentContext(this.name, constitution, securityGuard, executionId);
    return { ...context, repositoryRoot: path.resolve(repositoryRoot) };
  },
  async analyze(context = {}) {
    const root = context.repositoryRoot || process.cwd();
    const issues = [];
    const filesAnalyzed = [];
    const required = [
      'scripts/cyberveille/sources.json',
      'data/cyber-feed.json',
      'data/cyber-meta.json',
      'scripts/cyberveille/fetch-feed.mjs',
      '.github/workflows/cyberveille-feed.yml',
      'js/cyberveille.js'
    ];
    for (const file of required) {
      if (await fileExists(root, file)) filesAnalyzed.push(file);
      else issues.push(createIssue({
        id: `cyberwatch-missing-${file}`,
        agent: this.name,
        file,
        description: 'Fichier Cyberveille requis absent.',
        evidence: `${file} introuvable.`,
        severity: 'HIGH',
        impact: 'HIGH',
        recommendation: 'Restaurer le fichier ou corriger la référence.',
        confidence: 1
      }));
    }

    let items = [];
    let meta = null;
    let sources = [];
    try {
      items = await readJSON(path.join(root, 'data/cyber-feed.json'));
      filesAnalyzed.push('data/cyber-feed.json');
    } catch (error) {
      issues.push(createIssue({
        id: 'cyberwatch-feed-json',
        agent: this.name,
        file: 'data/cyber-feed.json',
        description: 'Flux Cyberveille invalide ou illisible.',
        evidence: error.message,
        severity: 'HIGH',
        impact: 'HIGH',
        recommendation: 'Corriger le JSON et relancer la collecte.',
        confidence: 1
      }));
    }
    try {
      meta = await readJSON(path.join(root, 'data/cyber-meta.json'));
      filesAnalyzed.push('data/cyber-meta.json');
    } catch (error) {
      issues.push(createIssue({
        id: 'cyberwatch-meta-json',
        agent: this.name,
        file: 'data/cyber-meta.json',
        description: 'Métadonnées Cyberveille invalides ou illisibles.',
        evidence: error.message,
        severity: 'HIGH',
        impact: 'HIGH',
        recommendation: 'Corriger cyber-meta.json.',
        confidence: 1
      }));
    }
    try {
      sources = await readJSON(path.join(root, 'scripts/cyberveille/sources.json'));
      filesAnalyzed.push('scripts/cyberveille/sources.json');
    } catch (error) {
      issues.push(createIssue({
        id: 'cyberwatch-sources-json',
        agent: this.name,
        file: 'scripts/cyberveille/sources.json',
        description: 'Sources Cyberveille invalides ou illisibles.',
        evidence: error.message,
        severity: 'HIGH',
        impact: 'HIGH',
        recommendation: 'Corriger sources.json.',
        confidence: 1
      }));
    }

    const now = Date.now();
    if (meta?.lastRun) {
      const lastRun = new Date(meta.lastRun).getTime();
      if (!Number.isFinite(lastRun)) {
        issues.push(createIssue({
          id: 'cyberwatch-invalid-last-run',
          agent: this.name,
          file: 'data/cyber-meta.json',
          description: 'Date de dernière collecte invalide.',
          evidence: meta.lastRun,
          severity: 'HIGH',
          impact: 'HIGH',
          recommendation: 'Produire une date ISO valide.',
          confidence: 1
        }));
      } else if (now - lastRun > RETENTION_MS) {
        issues.push(createIssue({
          id: 'cyberwatch-stale-data',
          agent: this.name,
          file: 'data/cyber-meta.json',
          description: 'Les données Cyberveille sont anciennes.',
          evidence: `Dernière collecte: ${meta.lastRun}`,
          severity: 'HIGH',
          impact: 'HIGH',
          recommendation: 'Exécuter ou corriger le workflow de collecte.',
          confidence: 1
        }));
      }
    }

    const links = new Set();
    const titles = new Set();
    let expired = 0;
    let invalidDates = 0;
    let invalidSeverity = 0;
    for (const item of items) {
      if (links.has(item.link)) {
        issues.push(createIssue({
          id: `cyberwatch-dupe-link-${item.link}`,
          agent: this.name,
          file: 'data/cyber-feed.json',
          description: 'Doublon de lien dans le flux.',
          evidence: item.link,
          severity: 'MEDIUM',
          impact: 'LOW',
          recommendation: 'Dédupliquer avant publication.',
          confidence: 1
        }));
      }
      links.add(item.link);
      const titleKey = (item.title || '').trim().toLowerCase();
      if (titles.has(titleKey)) {
        issues.push(createIssue({
          id: `cyberwatch-dupe-title-${titleKey}`,
          agent: this.name,
          file: 'data/cyber-feed.json',
          description: 'Doublon de titre dans le flux.',
          evidence: item.title,
          severity: 'LOW',
          impact: 'LOW',
          recommendation: 'Dédupliquer par titre normalisé.',
          confidence: 0.9
        }));
      }
      titles.add(titleKey);
      const timestamp = new Date(item.pubDate).getTime();
      if (!Number.isFinite(timestamp)) invalidDates++;
      else if (now - timestamp > RETENTION_MS) expired++;
      if (!['normal', 'cve', 'critical'].includes(item.severity)) invalidSeverity++;
    }

    if (invalidDates) issues.push(createIssue({
      id: 'cyberwatch-invalid-item-dates',
      agent: this.name,
      file: 'data/cyber-feed.json',
      description: `${invalidDates} article(s) ont une date invalide.`,
      evidence: `${invalidDates} dates invalides`,
      severity: 'MEDIUM',
      impact: 'MEDIUM',
      recommendation: 'Refuser les articles sans date valide.',
      confidence: 1
    }));
    if (expired) issues.push(createIssue({
      id: 'cyberwatch-expired-items',
      agent: this.name,
      file: 'data/cyber-feed.json',
      description: `${expired} article(s) dépassent la fenêtre de 7 jours.`,
      evidence: `${expired} articles expirés`,
      severity: 'MEDIUM',
      impact: 'MEDIUM',
      recommendation: 'Appliquer la purge à 7 jours.',
      confidence: 1
    }));
    if (invalidSeverity) issues.push(createIssue({
      id: 'cyberwatch-invalid-severity',
      agent: this.name,
      file: 'data/cyber-feed.json',
      description: `${invalidSeverity} niveau(x) de severite invalide(s).`,
      evidence: `${invalidSeverity} severites invalides`,
      severity: 'MEDIUM',
      impact: 'MEDIUM',
      recommendation: 'Limiter à normal, cve ou critical.',
      confidence: 1
    }));

    if (meta?.totalItems !== undefined && meta.totalItems !== items.length) {
      issues.push(createIssue({
        id: 'cyberwatch-meta-count',
        agent: this.name,
        file: 'data/cyber-meta.json',
        description: 'Le nombre total des métadonnées diffère du flux.',
        evidence: `meta=${meta.totalItems}, feed=${items.length}`,
        severity: 'MEDIUM',
        impact: 'MEDIUM',
        recommendation: 'Synchroniser totalItems avec le flux généré.',
        confidence: 1
      }));
    }

    return validateResult(createResult({
      agent: this.name,
      issues,
      recommendations: issues.length
        ? ['Corriger la collecte et la cohérence des données avant publication.']
        : ['Cyberveille déterministe cohérente.'],
      filesAnalyzed,
      metrics: {
        sources: sources.length,
        items: items.length,
        expired,
        invalidDates,
        invalidSeverity,
        issues: issues.length
      }
    }));
  },
  validateResult
};
