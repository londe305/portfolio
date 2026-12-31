import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createAgentContext } from '../core/constitution-loader.mjs';
import { createIssue, createResult, validateResult, lineNumber } from '../core/specialist-result.mjs';
import { walkFiles } from '../core/repository-audit.mjs';

const REQUIRED_TOKENS = ['--c', '--purple', '--bg', '--card', '--border', '--nav-h'];

export const designAgent = {
  name: 'design',
  description: 'Analyse déterministe du design responsive, CSS, animations et identité cyberpunk.',
  async prepareContext({ constitution, securityGuard, executionId, repositoryRoot = process.cwd() } = {}) {
    const context = await createAgentContext(this.name, constitution, securityGuard, executionId);
    return { ...context, repositoryRoot: path.resolve(repositoryRoot) };
  },
  async analyze(context = {}) {
    const root = context.repositoryRoot || process.cwd();
    const issues = [];
    const filesAnalyzed = [];
    const cssFiles = await walkFiles(root, path.join(root, 'css'), file => file.endsWith('.css'));
    const htmlFiles = await walkFiles(root, path.join(root, 'components'), file => file.endsWith('.html'));
    const cssContents = await Promise.all(cssFiles.map(async file => ({
      file,
      content: await readFile(file, 'utf8')
    })));
    const reducedMotionConfigured = cssContents.some(({ content }) =>
      content.includes('prefers-reduced-motion'));

    for (const { file, content } of cssContents) {
      const relative = path.relative(root, file).replace(/\\/g, '/');
      filesAnalyzed.push(relative);
      if (/animation\s*:/i.test(content) && !content.includes('prefers-reduced-motion')) {
        if (!reducedMotionConfigured) {
          issues.push(createIssue({
            id: `design-reduced-motion-${relative}`,
            agent: this.name,
            file: relative,
            description: 'Animations présentes sans règle globale de mouvement réduit.',
            evidence: content.match(/animation\s*:[^\n]+/)?.[0] || 'animation',
            severity: 'MEDIUM',
            impact: 'MEDIUM',
            recommendation: 'Ajouter ou conserver une règle prefers-reduced-motion couvrant les animations.',
            confidence: 0.8
          }));
        }
      }
    }

    const globalCss = path.join(root, 'css', 'global.css');
    let globalContent = '';
    try {
      globalContent = await readFile(globalCss, 'utf8');
      filesAnalyzed.push('css/global.css');
    } catch {
      issues.push(createIssue({
        id: 'design-global-css-missing',
        agent: this.name,
        file: 'css/global.css',
        description: 'Feuille CSS globale absente.',
        evidence: 'css/global.css est introuvable.',
        severity: 'HIGH',
        impact: 'HIGH',
        recommendation: 'Restaurer css/global.css.',
        confidence: 1
      }));
    }
    for (const token of REQUIRED_TOKENS) {
      if (globalContent && !globalContent.includes(token)) {
        issues.push(createIssue({
          id: `design-token-${token}`,
          agent: this.name,
          file: 'css/global.css',
          description: `Variable CSS attendue ${token} absente.`,
          evidence: token,
          severity: 'MEDIUM',
          impact: 'MEDIUM',
          recommendation: `Définir ${token} dans les variables globales ou vérifier son usage.`,
          confidence: 1
        }));
      }
    }

    const navCss = path.join(root, 'css', 'navigation.css');
    try {
      const navContent = await readFile(navCss, 'utf8');
      filesAnalyzed.push('css/navigation.css');
      if (!navContent.includes('@media')) {
        issues.push(createIssue({
          id: 'design-mobile-navigation',
          agent: this.name,
          file: 'css/navigation.css',
          description: 'Aucune règle responsive détectée pour la navigation.',
          evidence: '@media absent',
          severity: 'MEDIUM',
          impact: 'MEDIUM',
          recommendation: 'Conserver ou ajouter les règles responsive du menu mobile.',
          confidence: 0.8
        }));
      }
    } catch {
      // Absence signalée par le Code Agent si nécessaire.
    }

    for (const file of htmlFiles) {
      const relative = path.relative(root, file).replace(/\\/g, '/');
      filesAnalyzed.push(relative);
      const content = await readFile(file, 'utf8');
      if (relative === 'components/game.html' && content.includes('canvas') && !content.includes('tabindex')) {
        issues.push(createIssue({
          id: 'design-game-keyboard',
          agent: this.name,
          file: relative,
          description: 'Canvas du jeu sans cible clavier explicite.',
          evidence: 'canvas sans tabindex',
          severity: 'MEDIUM',
          impact: 'MEDIUM',
          recommendation: 'Conserver une cible clavier accessible pour le jeu.',
          confidence: 0.7
        }));
      }
    }

    return validateResult(createResult({
      agent: this.name,
      issues,
      recommendations: issues.length
        ? ['Valider visuellement les changements responsive avec Playwright.']
        : ['Aucun problème déterministe de design détecté.'],
      filesAnalyzed,
      metrics: {
        cssFiles: cssFiles.length,
        htmlFiles: htmlFiles.length,
        issues: issues.length,
        reducedMotionConfigured
      }
    }));
  },
  validateResult
};
