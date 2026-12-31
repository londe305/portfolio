import { createAgentContext, loadPortfolioConstitution } from './constitution-loader.mjs';
import { specialists } from '../specialists/index.mjs';
import { SecurityGuard } from './security-guard.mjs';

export async function runAnalysisCycle({
  repositoryRoot = process.cwd(),
  executionId = null,
  approvalProvider = null
} = {}) {
  const constitution = await loadPortfolioConstitution();
  const securityGuard = new SecurityGuard({
    repositoryRoot,
    executionId,
    approvalProvider
  });
  const contexts = await Promise.all(
    specialists.map(async specialist => ({
      specialist,
      context: await specialist.prepareContext({
        constitution,
        securityGuard,
        executionId
      })
    }))
  );

  return {
    constitutionLoaded: Boolean(constitution),
    constitutionCharacters: constitution.length,
    securityGuardInitialized: Boolean(securityGuard),
    agents: contexts.map(({ specialist, context }) => ({
      name: specialist.name,
      receivesConstitution: context.constitution === constitution
    }))
  };
}
