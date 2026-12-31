import { jsonResponse } from '../security/http.mjs';
import { requireRole } from '../auth/authorization.mjs';
import { D1Service } from '../services/d1.mjs';
import { KVService } from '../services/kv.mjs';
import { GitHubActionsService } from '../services/github-actions.mjs';
import { GitHubAppService } from '../services/github-app.mjs';
import { readJson } from '../validation/request-validation.mjs';

export function createRoutes(env, ctx) {
  const db = new D1Service(env.TITAN_DB);
  const kv = new KVService(env.TITAN_KV);
  const actions = new GitHubActionsService({
    fetchImpl: globalThis.fetch,
    dispatchUrl: env.TITAN_GITHUB_ACTIONS_DISPATCH_URL,
    token: env.TITAN_GITHUB_ACTIONS_TOKEN
  });
  const githubApp = new GitHubAppService({
    fetchImpl: globalThis.fetch,
    appId: env.TITAN_GITHUB_APP_ID,
    privateKey: env.TITAN_GITHUB_APP_PRIVATE_KEY
  });

  return async (route, request, identity) => {
    requireRole(identity, ['viewer', 'operator', 'admin']);
    if (route.action === 'status') return jsonResponse(await db.status());
    if (route.action === 'agents') return jsonResponse(await db.listAgents());
    if (route.action === 'reports') return jsonResponse(await db.listReports());
    if (route.action === 'report-detail') {
      const report = await db.getReport(route.target);
      if (!report) {
        const error = new Error('Rapport introuvable.');
        error.status = 404;
        throw error;
      }
      return jsonResponse(report);
    }
    if (route.action === 'corrections') return jsonResponse(await db.listCorrections());
    if (route.action === 'pull-requests') return jsonResponse(await db.listPullRequests());

    requireRole(identity, ['operator', 'admin']);
    if (route.action === 'audit' || route.action === 'dry-run-fix') {
      const body = await readJson(request);
      const executionId = body.executionId || crypto.randomUUID();
      if (body.executionId && typeof body.executionId !== 'string') {
        const error = new Error('executionId invalide.');
        error.status = 400;
        throw error;
      }
      if (body.executionId && !/^titan-[A-Za-z0-9_-]{8,64}$/.test(body.executionId)) {
        const error = new Error('executionId invalide.');
        error.status = 400;
        throw error;
      }
      await db.createExecution(executionId, route.action, identity.subject);
      await actions.dispatch({
        action: route.action,
        executionId,
        requestedBy: identity.subject
      });
      return jsonResponse({ executionId, status: 'queued' }, 202);
    }
    if (route.action === 'approve' || route.action === 'reject') {
      requireRole(identity, ['admin']);
      const body = await readJson(request);
      if (!body.diffHash || typeof body.diffHash !== 'string' ||
          !/^[a-f0-9]{64}$/i.test(body.diffHash)) {
        const error = new Error('diffHash SHA-256 requis.');
        error.status = 400;
        throw error;
      }
      const result = await db.decideApproval(route.target, route.action, identity.subject, body);
      return jsonResponse(result);
    }
    return jsonResponse({ error: 'Action non implémentée.' }, 501);
  };
}
