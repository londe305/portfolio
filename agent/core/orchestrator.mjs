import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPortfolioConstitution } from './constitution-loader.mjs';
import { specialists as allSpecialists } from '../specialists/index.mjs';
import { SecurityGuard } from './security-guard.mjs';
import { AIClient } from './ai-client.mjs';
import { createMissionPlan } from './planner.mjs';
import {
  registerCoreTools,
  getToolDefinitions,
  executeTool,
  resetToolCallCount
} from './tool-registry.mjs';
import { Reporter } from './reporter.mjs';
import { validateResult } from './specialist-result.mjs';
import { calculateHealthScore } from './health-score.mjs';
import { CorrectionEngine } from './correction-engine.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SYSTEM_PROMPT_PATH = path.resolve(__dirname, '..', 'prompts', 'system.md');

async function loadSystemPrompt() {
  const content = await readFile(SYSTEM_PROMPT_PATH, 'utf8');
  if (!content.trim()) throw new Error('Le system prompt TITAN est vide.');
  return content;
}

export function deduplicateIssues(results) {
  const seen = new Set();
  const issues = [];
  for (const result of results) {
    for (const issue of result.issues) {
      const key = [issue.agent, issue.file, issue.line || '', issue.description].join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      issues.push(issue);
    }
  }
  return issues;
}

function parseToolArguments(raw) {
  try {
    return typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch {
    throw new Error('Arguments d outil JSON invalides.');
  }
}

export async function runFunctionCalling({
  aiClient,
  systemPrompt,
  initialInput,
  tools,
  maxTurns = 6,
  maxToolCalls = Number(process.env.TITAN_MAX_TOOL_CALLS || 20),
  signal
}) {
  let input = initialInput;
  let previousResponseId = undefined;
  let toolCalls = 0;
  const seenCalls = new Set();
  let usage = null;

  for (let turn = 0; turn < maxTurns; turn++) {
    if (signal?.aborted) throw new Error('Timeout global du cycle IA.');
    const response = await aiClient.createResponse({
      systemPrompt,
      input,
      previousResponseId,
      tools,
      signal
    });
    previousResponseId = response.id;
    usage = response.usage || usage;
    const calls = typeof aiClient.extractFunctionCalls === 'function'
      ? aiClient.extractFunctionCalls(response)
      : [];
    if (!calls.length) return {
      text: aiClient.extractText(response),
      usage,
      toolCalls
    };

    const outputs = [];
    for (const call of calls) {
      if (toolCalls >= maxToolCalls) throw new Error('Limite d appels d outils atteinte.');
      toolCalls++;
      const key = `${call.name}|${call.arguments}|${call.callId}`;
      if (seenCalls.has(key)) throw new Error('Boucle d appels d outils détectée.');
      seenCalls.add(key);
      let output;
      try {
        const args = parseToolArguments(call.arguments);
        output = await executeTool(call.name, args, { maxCalls });
      } catch (error) {
        output = { error: error.message };
      }
      outputs.push({
        type: 'function_call_output',
        call_id: call.callId,
        output: JSON.stringify(output)
      });
    }
    input = outputs;
  }
  throw new Error('Limite de tours Function Calling atteinte.');
}

export async function runAnalysisCycle({
  repositoryRoot = process.cwd(),
  executionId = null,
  approvalProvider = null,
  mission = null,
  aiClient = null,
  mode = 'audit',
  maxTurns = 6,
  timeoutMs = Number(process.env.TITAN_TIMEOUT_MS || 30000)
} = {}) {
  const constitution = await loadPortfolioConstitution();
  const systemPrompt = await loadSystemPrompt();
  const securityGuard = new SecurityGuard({
    repositoryRoot,
    executionId,
    approvalProvider
  });
  const reporter = new Reporter({ executionId });
  const plan = mission ? createMissionPlan(mission) : null;
  const selectedNames = plan ? new Set(plan.specialists) : new Set(allSpecialists.map(agent => agent.name));
  const selectedAgents = allSpecialists.filter(agent => selectedNames.has(agent.name));

  const contexts = await Promise.all(selectedAgents.map(async specialist => ({
    specialist,
    context: await specialist.prepareContext({
      constitution,
      securityGuard,
      executionId,
      repositoryRoot
    })
  })));

  const settled = await Promise.allSettled(contexts.map(async ({ specialist, context }) => {
    const result = await specialist.analyze(context);
    return validateResult(result);
  }));
  const agentResults = settled.map((entry, index) => {
    if (entry.status === 'fulfilled') return entry.value;
    return {
      agent: selectedAgents[index].name,
      status: 'failed',
      issues: [],
      recommendations: [],
      filesAnalyzed: [],
      metrics: {},
      errors: [entry.reason?.message || 'Analyse échouée']
    };
  });

  const issues = deduplicateIssues(agentResults);
  const healthScore = calculateHealthScore(agentResults);
  resetToolCallCount();
  registerCoreTools({ repositoryRoot, reporter });

  let aiSummary = null;
  let aiUsage = null;
  let aiError = null;
  const resolvedAIClient = aiClient || new AIClient();
  const hasAIConfiguration = aiClient || Boolean(resolvedAIClient.apiKey);

  if (mission && hasAIConfiguration) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const initialInput = JSON.stringify({
        mission,
        plan,
        specialistResults: agentResults,
        constitutionPath: 'agent/prompts/portfolio-constitution.md',
        securityStatus: 'active'
      });
      const aiResult = await runFunctionCalling({
        aiClient: resolvedAIClient,
        systemPrompt,
        initialInput,
        tools: getToolDefinitions(),
        maxTurns,
        signal: controller.signal
      });
      clearTimeout(timeout);
      aiSummary = aiResult.text;
      aiUsage = aiResult.usage;
    } catch (error) {
      aiError = error.message;
      aiSummary = null;
    } finally {
      clearTimeout(timeout);
    }

  }

  const report = reporter.publish({
    mission: mission || 'Audit déterministe',
    agents: agentResults.map(result => result.agent),
    issues,
    risk: plan?.risk || 'LOW',
    recommendations: agentResults.flatMap(result => result.recommendations),
    tests: ['node --test'],
    result: aiError ? 'completed-with-ai-error' : 'completed',
    usage: aiUsage,
    healthScore,
    agentResults
  });

  return {
    constitutionLoaded: Boolean(constitution),
    constitutionCharacters: constitution.length,
    securityGuardInitialized: Boolean(securityGuard),
    systemPromptLoaded: Boolean(systemPrompt),
    mode,
    plan,
    aiSummary,
    aiError,
    healthScore,
    agents: agentResults.map(result => ({
      name: result.agent,
      status: result.status,
      receivesConstitution: contexts.find(entry => entry.specialist.name === result.agent)?.context.constitution === constitution
    })),
    agentResults,
    issues,
    report
  };
}

export async function runDryRunFix({
  repositoryRoot = process.cwd(),
  executionId = null
} = {}) {
  const audit = await runAnalysisCycle({
    repositoryRoot,
    executionId,
    mission: null
  });
  const correctionEngine = new CorrectionEngine({
    repositoryRoot,
    executor: null,
    gitManager: null,
    testEngine: null,
    dryRun: true
  });
  const proposals = audit.issues.map(issue => {
    const risk = correctionEngine.determineRisk(issue);
    return {
      issue,
      risk,
      patchRequired: false,
      status: risk === 'CRITICAL' ? 'blocked' : 'proposal'
    };
  });
  return {
    ...audit,
    mode: 'dry-run-fix',
    proposals,
    report: {
      ...audit.report,
      actions: proposals
    }
  };
}
