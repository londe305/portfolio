import { createAgentContext, loadPortfolioConstitution } from './constitution-loader.mjs';
import { specialists } from '../specialists/index.mjs';

export async function runAnalysisCycle() {
  const constitution = await loadPortfolioConstitution();
  const contexts = await Promise.all(
    specialists.map(async specialist => ({
      specialist,
      context: await createAgentContext(specialist.name)
    }))
  );

  return {
    constitutionLoaded: Boolean(constitution),
    constitutionCharacters: constitution.length,
    agents: contexts.map(({ specialist, context }) => ({
      name: specialist.name,
      receivesConstitution: context.constitution === constitution
    }))
  };
}
