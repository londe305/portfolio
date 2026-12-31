import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createAgentContext } from '../core/constitution-loader.mjs';
import { createIssue, createResult, validateResult, lineNumber } from '../core/specialist-result.mjs';
import { walkFiles } from '../core/repository-audit.mjs';

function extractKeys(source) {
  return [...source.matchAll(/"([^"]+)"\s*:/g)].map(match => match[1]);
}

function extractLanguageSection(source, language) {
  const marker = language === 'fr' ? 'fr:' : 'en:';
  const start = source.indexOf(`\n  ${marker}`);
  if (start < 0) return '';
  const next = language === 'fr' ? source.indexOf('\n  en:', start + 1) : source.indexOf('\n};', start + 1);
  return source.slice(start, next > start ? next : source.length);
}

export const languageAgent = {
  name: 'language',
  description: 'Audit déterministe des clés i18n françaises et anglaises.',
  async prepareContext({ constitution, securityGuard, executionId, repositoryRoot = process.cwd() } = {}) {
    const context = await createAgentContext(this.name, constitution, securityGuard, executionId);
    return { ...context, repositoryRoot: path.resolve(repositoryRoot) };
  },
  async analyze(context = {}) {
    const root = context.repositoryRoot || process.cwd();
    const issues = [];
    const filesAnalyzed = [];
    const languagePath = path.join(root, 'js', 'language.js');
    const source = await readFile(languagePath, 'utf8');
    filesAnalyzed.push('js/language.js');

    const frSection = extractLanguageSection(source, 'fr');
    const enSection = extractLanguageSection(source, 'en');
    const frKeys = extractKeys(frSection);
    const enKeys = extractKeys(enSection);

    const components = await walkFiles(root, path.join(root, 'components'), file => file.endsWith('.html'));
    const usedKeys = new Set();
    for (const file of components) {
      const relative = path.relative(root, file).replace(/\\/g, '/');
      filesAnalyzed.push(relative);
      const content = await readFile(file, 'utf8');
      for (const match of content.matchAll(/data-i18n(?:-html)?=["']([^"']+)["']/g)) usedKeys.add(match[1]);
    }

    for (const key of usedKeys) {
      if (!frKeys.includes(key)) issues.push(createIssue({
        id: `language-fr-missing-${key}`,
        agent: this.name,
        file: 'js/language.js',
        description: `Clé ${key} utilisée mais absente du français.`,
        evidence: key,
        severity: 'HIGH',
        impact: 'HIGH',
        recommendation: 'Ajouter la clé française sans supprimer les clés existantes.',
        confidence: 1
      }));
      if (!enKeys.includes(key)) issues.push(createIssue({
        id: `language-en-missing-${key}`,
        agent: this.name,
        file: 'js/language.js',
        description: `Clé ${key} utilisée mais absente de l anglais.`,
        evidence: key,
        severity: 'HIGH',
        impact: 'HIGH',
        recommendation: 'Ajouter la clé anglaise sans supprimer les clés existantes.',
        confidence: 1
      }));
    }

    const duplicateFr = frKeys.filter((key, index) => frKeys.indexOf(key) !== index);
    const duplicateEn = enKeys.filter((key, index) => enKeys.indexOf(key) !== index);
    for (const key of [...new Set([...duplicateFr, ...duplicateEn])]) {
      issues.push(createIssue({
        id: `language-duplicate-${key}`,
        agent: this.name,
        file: 'js/language.js',
        description: `Clé i18n dupliquée: ${key}`,
        evidence: key,
        severity: 'MEDIUM',
        impact: 'MEDIUM',
        recommendation: 'Conserver une seule définition de clé.',
        confidence: 1
      }));
    }

    const emptyValuePattern = /^\s*"([^"]+)"\s*:\s*"?"\s*,?\s*$/gm;
    for (const match of source.matchAll(emptyValuePattern)) {
      issues.push(createIssue({
        id: `language-empty-${match[1]}`,
        agent: this.name,
        file: 'js/language.js',
        line: lineNumber(source, match[0]),
        description: 'Traduction vide détectée.',
        evidence: match[1],
        severity: 'MEDIUM',
        impact: 'MEDIUM',
        recommendation: 'Ajouter une traduction ou documenter explicitement la valeur.',
        confidence: 0.9
      }));
    }

    const unused = [...frKeys].filter(key => !usedKeys.has(key));
    return validateResult(createResult({
      agent: this.name,
      issues,
      recommendations: issues.length
        ? ['Corriger uniquement les clés vérifiées et ne supprimer aucune clé sans validation.']
        : ['Aucune incohérence i18n déterministe détectée.'],
      filesAnalyzed,
      metrics: {
        frenchKeys: frKeys.length,
        englishKeys: enKeys.length,
        usedKeys: usedKeys.size,
        unusedFrenchKeys: unused.length,
        issues: issues.length
      }
    }));
  },
  validateResult
};
