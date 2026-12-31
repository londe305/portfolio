import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';

const tools = new Map();
let toolCallCount = 0;

function defineTool({ name, description, argumentsSchema, permissions, handler }) {
  if (!name || !description || typeof handler !== 'function') throw new TypeError('Definition d outil invalide.');
  tools.set(name, { name, description, argumentsSchema, permissions, handler });
}

export function registerCoreTools({ repositoryRoot, reporter }) {
  defineTool({
    name: 'inspect_repository',
    description: 'Inspecte les chemins du depot autorises.',
    argumentsSchema: { type: 'object', properties: { directory: { type: 'string' } }, required: [] },
    permissions: ['read'],
    handler: async ({ directory = '.' } = {}) => {
      const root = path.resolve(repositoryRoot);
      const target = path.resolve(root, directory);
      if (!target.startsWith(`${root}${path.sep}`) && target !== root) throw new Error('Chemin hors depot.');
      const normalized = path.relative(root, target).replace(/\\/g, '/');
      if (normalized === '.git' || normalized.startsWith('.git/') ||
          normalized === '.env' || normalized.includes('private')) {
        throw new Error('Inspection sensible refusee.');
      }
      return readdir(target, { withFileTypes: true }).then(entries =>
        entries.map(entry => ({ name: entry.name, isDirectory: entry.isDirectory() }))
      );
    }
  });

  defineTool({
    name: 'analyze_file',
    description: 'Lit un fichier texte autorise du depot.',
    argumentsSchema: { type: 'object', properties: { file: { type: 'string' } }, required: ['file'] },
    permissions: ['read'],
    handler: async ({ file }) => {
      const root = path.resolve(repositoryRoot);
      const target = path.resolve(root, file);
      if (!target.startsWith(`${root}${path.sep}`) && target !== root) throw new Error('Chemin hors depot.');
      const normalized = path.relative(root, target).replace(/\\/g, '/');
      if (normalized === '.env' || normalized.startsWith('.env.') ||
          normalized.startsWith('.git/') || normalized.includes('private')) {
        throw new Error('Lecture sensible refusee.');
      }
      return readFile(target, 'utf8');
    }
  });

  defineTool({
    name: 'get_security_status',
    description: 'Retourne le statut du Security Guard.',
    argumentsSchema: { type: 'object', properties: {} },
    permissions: ['read'],
    handler: async () => ({ securityGuardActive: true })
  });

  defineTool({
    name: 'publish_report',
    description: 'Retourne un rapport structure sans l\'ecrire.',
    argumentsSchema: { type: 'object', properties: { report: { type: 'object' } }, required: ['report'] },
    permissions: ['read'],
    handler: async ({ report }) => reporter.publish(report)
  });

  defineTool({
    name: 'run_audit',
    description: 'Indique les audits autorises sans effectuer d\'ecriture.',
    argumentsSchema: { type: 'object', properties: { audit: { type: 'string' } }, required: ['audit'] },
    permissions: ['read'],
    handler: async ({ audit }) => ({ audit, mode: 'read-only', status: 'prepared' })
  });
}

export function getToolDefinitions() {
  return [...tools.values()].map(({ name, description, argumentsSchema, permissions }) =>
    ({
      type: 'function',
      name,
      description,
      parameters: argumentsSchema
    })
  );
}

export async function executeTool(name, args = {}, { maxCalls = Number(process.env.TITAN_MAX_TOOL_CALLS || 20) } = {}) {
  if (typeof maxCalls !== 'number' || maxCalls < 1) throw new Error('Limite d outils invalide.');
  if (toolCallCount >= maxCalls) throw new Error('Limite d appels d outils atteinte.');
  const tool = tools.get(name);
  if (!tool) throw new Error(`Outil interdit: ${name}`);
  if (!tool.permissions.includes('read')) throw new Error(`Permission refusée pour l outil: ${name}`);
  const validated = validateArguments(args, tool.argumentsSchema);
  toolCallCount++;
  try {
    return await tool.handler(validated);
  } catch (error) {
    throw error;
  }
}

export function validateArguments(args, schema) {
  if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Error('Arguments invalides.');
  const allowed = new Set(Object.keys(schema.properties || {}));
  for (const key of Object.keys(args)) if (!allowed.has(key)) throw new Error(`Argument interdit: ${key}`);
  for (const required of schema.required || []) if (!(required in args)) throw new Error(`Argument requis: ${required}`);
  return args;
}

export function resetToolCallCount() {
  toolCallCount = 0;
}
