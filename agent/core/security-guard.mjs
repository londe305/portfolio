import { realpath } from 'node:fs/promises';
import path from 'node:path';
import { loadProtectedResources } from './protected-resources.mjs';
import { SecurityJournal } from './security-journal.mjs';

export const GUARD_DECISION = Object.freeze({
  ALLOW: 'ALLOW',
  DENY: 'DENY',
  REQUIRES_APPROVAL: 'REQUIRES_APPROVAL'
});

const OPERATION_TYPES = new Set([
  'write',
  'overwrite',
  'delete',
  'rename',
  'move',
  'create'
]);

function normalizeSeparators(value) {
  return value.replace(/\\/g, '/');
}

function stripTrailingSeparators(value) {
  return value.replace(/\/+$/, '') || '/';
}

function normalizeResource(value) {
  return stripTrailingSeparators(normalizeSeparators(path.normalize(value)));
}

function isAbsoluteResource(value) {
  return path.isAbsolute(value) || /^[A-Za-z]:\//.test(normalizeSeparators(value)) || value.startsWith('/');
}

function isPathInside(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

async function resolveExistingOrNearestAncestor(candidate) {
  let current = candidate;
  const missing = [];
  while (true) {
    try {
      return { real: await realpath(current), missing };
    } catch (error) {
      if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error;
      missing.unshift(path.basename(current));
      const parent = path.dirname(current);
      if (parent === current) throw error;
      current = parent;
    }
  }
}

async function resolveRealPath(root, resourcePath) {
  const normalizedInput = normalizeSeparators(resourcePath);
  if (normalizedInput.includes('\0')) {
    throw new Error('Chemin contenant un caractere nul interdit.');
  }
  const segments = normalizedInput.split('/');
  if (segments.includes('..')) {
    throw new Error('Path traversal interdit.');
  }

  const absolute = isAbsoluteResource(resourcePath)
    ? path.resolve(resourcePath)
    : path.resolve(root, resourcePath);

  const resolved = await resolveExistingOrNearestAncestor(absolute);
  let real = resolved.real;
  for (const segment of resolved.missing) real = path.join(real, segment);
  if (!isPathInside(root, real)) {
    throw new Error('Chemin symbolique situe en dehors de la racine autorisee.');
  }
  return real;
}

function policyResourceMatches(resource, policyResource) {
  const left = normalizeResource(resource);
  const right = normalizeResource(policyResource);
  return left === right;
}

function policyDirectoryMatches(resource, policyDirectory) {
  const left = normalizeResource(resource);
  const right = normalizeResource(policyDirectory);
  return left === right || left.startsWith(`${right}/`);
}

export class SecurityGuard {
  constructor({
    repositoryRoot,
    policy = null,
    approvalProvider = null,
    executionId = null,
    journal = null
  } = {}) {
    if (!repositoryRoot) throw new TypeError('repositoryRoot est requis.');
    this.repositoryRoot = path.resolve(repositoryRoot);
    this.policyPromise = policy ? Promise.resolve(policy) : loadProtectedResources();
    this.approvalProvider = approvalProvider;
    this.executionId = executionId;
    this.journal = journal || new SecurityJournal();
  }

  async evaluate(operation, request = {}) {
    if (!OPERATION_TYPES.has(operation)) {
      return this.#deny(operation, request.agent || 'unknown', request.target, 'Type d\'operation non autorise.');
    }

    const policy = await this.policyPromise;
    const agent = request.agent || 'unknown';
    const targets = [request.target, request.destination].filter(Boolean);

    try {
      const realRepositoryRoot = await realpath(this.repositoryRoot);
      const resolvedTargets = [];
      for (const target of targets) {
        const resolved = await resolveRealPath(realRepositoryRoot, target);
        resolvedTargets.push({ original: target, resolved });
      }

      const relativeTargets = resolvedTargets.map(({ resolved }) =>
        normalizeSeparators(path.relative(realRepositoryRoot, resolved))
      );

      const protectedMatch = relativeTargets.some(relative =>
        policy.protectedResources.some(resource => policyResourceMatches(relative, resource))
      );
      if (protectedMatch) {
        return this.#deny(operation, agent, request.target, 'Ressource protegee par la constitution.');
      }

      const protectedDirectoryMatch = relativeTargets.some(relative =>
        (policy.protectedDirectories || []).some(resource => policyDirectoryMatches(relative, resource))
      );
      if (protectedDirectoryMatch) {
        return this.#deny(operation, agent, request.target, 'Repertoire protege.');
      }

      const approvalMatch = relativeTargets.some(relative =>
        (policy.requiresApprovalResources || []).some(resource => policyDirectoryMatches(relative, resource))
      );
      if (approvalMatch) {
        const approved = this.approvalProvider
          ? await this.approvalProvider({ operation, agent, targets: resolvedTargets })
          : false;
        const decision = approved ? GUARD_DECISION.ALLOW : GUARD_DECISION.REQUIRES_APPROVAL;
        await this.#record(operation, agent, request.target, decision, approved
          ? 'Validation humaine externe acceptee.'
          : 'Validation humaine externe requise.');
        return { decision, operation, target: request.target, destination: request.destination };
      }

      await this.#record(operation, agent, request.target, GUARD_DECISION.ALLOW, 'Operation autorisee.');
      return {
        decision: GUARD_DECISION.ALLOW,
        operation,
        target: request.target,
        destination: request.destination,
        resolvedTargets
      };
    } catch (error) {
      return this.#deny(operation, request.agent || 'unknown', request.target, error.message);
    }
  }

  async assertAllowed(operation, request) {
    const result = await this.evaluate(operation, request);
    if (result.decision !== GUARD_DECISION.ALLOW) {
      const error = new Error(`Operation ${operation} interdite: ${result.reason}`);
      error.guardDecision = result.decision;
      throw error;
    }
    return result;
  }

  async #deny(operation, agent, target, reason) {
    await this.#record(operation, agent, target, GUARD_DECISION.DENY, reason);
    return { decision: GUARD_DECISION.DENY, operation, target, reason };
  }

  async #record(operation, agent, target, decision, reason) {
    await this.journal.write({
      date: new Date().toISOString(),
      executionId: this.executionId,
      agent,
      operation,
      target,
      result: decision,
      reason
    });
  }
}
