import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const PORTFOLIO_CONSTITUTION_PATH = path.resolve(
  __dirname,
  '..',
  'prompts',
  'portfolio-constitution.md'
);

export async function loadPortfolioConstitution() {
  const content = await readFile(PORTFOLIO_CONSTITUTION_PATH, 'utf8');
  if (!content.trim()) {
    throw new Error('La constitution TITAN du portfolio est vide.');
  }
  return content;
}

export async function createAgentContext(agentName, constitution = null, securityGuard = null, executionId = null) {
  if (!agentName || typeof agentName !== 'string') {
    throw new TypeError('Le nom de l\'agent est requis.');
  }
  return {
    agentName,
    constitutionPath: PORTFOLIO_CONSTITUTION_PATH,
    constitution: constitution || await loadPortfolioConstitution(),
    securityGuard,
    executionId
  };
}
