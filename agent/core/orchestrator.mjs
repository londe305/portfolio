import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAgentContext, loadPortfolioConstitution } from './constitution-loader.mjs';
import { specialists } from '../specialists/index.mjs';
import { SecurityGuard } from './security-guard.mjs';
import { AIClient } from './ai-client.mjs';
import { createMissionPlan } from './planner.mjs';
import { registerCoreTools, getToolDefinitions, resetToolCallCount } from './tool-registry.mjs';
import { Reporter } from './reporter.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SYSTEM_PROMPT_PATH = path.resolve(__dirname, '..', 'prompts', 'system.md');

async function loadSystemPrompt() {
  const content = await readFile(SYSTEM_PROMPT_PATH, 'utf8');
  if (!content.trim()) throw new Error('Le system prompt TITAN est vide.');
  return content;
}

export async function runAnalysisCycle({
  repositoryRoot = process.cwd(),
  executionId = null,
  approvalProvider = null,
  mission = null,
  aiClient = null,
  mode = 'audit'
} = {}) {
  const constitution = await loadPortfolioConstitution();
  const systemPrompt = await loadSystemPrompt();
  const securityGuard = new SecurityGuard({
    repositoryRoot,
    executionId,
    approvalProvider
  });
  const reporter = new Reporter({ executionId });
  const resolvedAIClient = aiClient || new AIClient();
  if (mission) resolvedAIClient.assertConfigured();
  resetToolCallCount();
  registerCoreTools({ repositoryRoot, reporter });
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

  const plan = mission ? createMissionPlan(mission) : null;
  let aiSummary = null;
  let aiUsage = null;
  if (mission) {
    const response = await resolvedAIClient.createResponse({
      systemPrompt,
      userPrompt: JSON.stringify({
        constitution,
        mission,
        plan,
        specialistContexts: contexts.map(({ specialist, context }) => ({
          specialist: specialist.name,
          constitutionPath: context.constitutionPath
        }))
      }),
      tools: getToolDefinitions()
    });
    aiSummary = resolvedAIClient.extractText(response);
    aiUsage = response.usage || null;
  }

  return {
    constitutionLoaded: Boolean(constitution),
    constitutionCharacters: constitution.length,
    securityGuardInitialized: Boolean(securityGuard),
    systemPromptLoaded: Boolean(systemPrompt),
    mode,
    plan,
    aiSummary,
    agents: contexts.map(({ specialist, context }) => ({
      name: specialist.name,
      receivesConstitution: context.constitution === constitution
    })),
    report: reporter.publish({
      mission: mission || 'Initialisation TITAN',
      agents: contexts.map(({ specialist }) => specialist.name),
      risk: plan?.risk || 'LOW',
      result: 'completed',
      usage: aiUsage
    })
  };
}
