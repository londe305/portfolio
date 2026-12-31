import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createAgentContext } from '../core/constitution-loader.mjs';
import { createIssue, createResult, validateResult, lineNumber } from '../core/specialist-result.mjs';
import { walkFiles, fileExists } from '../core/repository-audit.mjs';

const execFileAsync = promisify(execFile);

async function someAsync(items, predicate) {
  for (const item of items) if (await predicate(item)) return true;
  return false;
}

async function checkJavaScript(root, file) {
  try {
    await execFileAsync(process.execPath, ['--check', path.join(root, file)], { cwd: root });
    return null;
  } catch (error) {
    return error.stderr || error.message;
  }
}

export const codeAgent = {
  name: 'code',
  description: 'Analyse déterministe du code HTML, CSS, JavaScript, JSON et scripts.',
  async prepareContext({ constitution, securityGuard, executionId, repositoryRoot = process.cwd() } = {}) {
    const context = await createAgentContext(this.name, constitution, securityGuard, executionId);
    return { ...context, repositoryRoot: path.resolve(repositoryRoot) };
  },
  async analyze(context = {}) {
    const root = context.repositoryRoot || process.cwd();
    const issues = [];
    const errors = [];
    const filesAnalyzed = [];
    const files = await walkFiles(root, root, file => /\.(?:html|css|js|mjs|json)$/.test(file));
    filesAnalyzed.push(...files.map(file => path.relative(root, file).replace(/\\/g, '/')));

    for (const file of files) {
      const relative = path.relative(root, file).replace(/\\/g, '/');
      if (!/\.(?:js|mjs)$/.test(relative)) continue;
      const diagnostic = await checkJavaScript(root, relative);
      if (diagnostic) {
        issues.push(createIssue({
          id: `code-syntax-${relative.replace(/[^a-z0-9]/gi, '-')}`,
          agent: this.name,
          file: relative,
          description: 'Erreur de syntaxe JavaScript détectée.',
          evidence: diagnostic.trim().split(/\r?\n/).slice(-2).join('\n'),
          severity: 'HIGH',
          impact: 'HIGH',
          recommendation: 'Corriger la syntaxe et relancer node --check.',
          confidence: 1
        }));
      }
    }

    const jsFiles = files.filter(file => /\.(?:js|mjs)$/.test(file));
    for (const file of jsFiles) {
      const relative = path.relative(root, file).replace(/\\/g, '/');
      const content = await readFile(file, 'utf8');
      const imports = [...content.matchAll(/(?:from\s+|import\s*\(\s*)['"]([^'"]+)['"]/g)];
      for (const match of imports) {
        const specifier = match[1];
        if (!specifier.startsWith('.')) continue;
        const resolved = path.resolve(path.dirname(file), specifier);
        const candidates = [resolved, `${resolved}.js`, `${resolved}.mjs`, path.join(resolved, 'index.js'), path.join(resolved, 'index.mjs')];
        if (!await someAsync(candidates, async candidate =>
          fileExists(root, path.relative(root, candidate)))) {
          issues.push(createIssue({
            id: `code-import-${relative}-${specifier}`,
            agent: this.name,
            file: relative,
            line: lineNumber(content, match[0]),
            description: 'Import local non résolu.',
            evidence: match[0],
            severity: 'HIGH',
            impact: 'HIGH',
            recommendation: 'Corriger le chemin ou créer le fichier référencé.',
            confidence: 1
          }));
        }
      }
    }

    const htmlFiles = files.filter(file => file.endsWith('.html'));
    for (const file of htmlFiles) {
      const relative = path.relative(root, file).replace(/\\/g, '/');
      const content = await readFile(file, 'utf8');
      const refs = [...content.matchAll(/(?:src|href)=["']([^"']+)["']/gi)];
      for (const match of refs) {
        const ref = match[1];
        if (/^(?:https?:|mailto:|tel:|#|data:)/i.test(ref)) continue;
        const target = ref.split(/[?#]/)[0];
        if (!target) continue;
        const resolved = path.resolve(root, target);
        if (!await fileExists(root, path.relative(root, resolved))) {
          issues.push(createIssue({
            id: `code-reference-${relative}-${target}`,
            agent: this.name,
            file: relative,
            line: lineNumber(content, match[0]),
            description: 'Ressource locale référencée mais inexistante.',
            evidence: match[0],
            severity: 'MEDIUM',
            impact: 'MEDIUM',
            recommendation: 'Corriger le chemin ou ajouter la ressource.',
            confidence: 1
          }));
        }
      }
    }

    const mainPath = path.join(root, 'js', 'main.js');
    if (await fileExists(root, 'js/main.js')) {
      const main = await readFile(mainPath, 'utf8');
      const componentNames = [...main.matchAll(/\[\s*['"]([^'"]+)['"]\s*,\s*['"]([^'"]+)['"]\s*\]/g)]
        .map(match => ({ name: match[1], mount: match[2] }));
      for (const component of componentNames) {
        if (!await fileExists(root, `components/${component.name}.html`)) {
          issues.push(createIssue({
            id: `code-component-${component.name}`,
            agent: this.name,
            file: 'js/main.js',
            description: 'Composant déclaré dans main.js mais fichier HTML absent.',
            evidence: component.name,
            severity: 'HIGH',
            impact: 'HIGH',
            recommendation: 'Créer le composant ou retirer son montage.',
            confidence: 1
          }));
        }
      }
    }

    return validateResult(createResult({
      agent: this.name,
      issues,
      recommendations: issues.length
        ? ['Corriger les erreurs vérifiées avant toute fusion.']
        : ['Aucune erreur déterministe critique détectée.'],
      filesAnalyzed,
      metrics: { files: filesAnalyzed.length, issues: issues.length, syntaxChecks: jsFiles.length },
      errors
    }));
  },
  validateResult
};
