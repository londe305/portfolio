import path from 'node:path';
import { runAnalysisCycle, runDryRunFix } from '../../agent/core/orchestrator.mjs';

const argument = process.argv.find(value => value.startsWith('--mode='));
const mode = argument?.split('=', 2)[1] || 'diagnostic';

if (!['audit', 'diagnostic', 'dry-run-fix', 'fix'].includes(mode)) {
  console.error(`Mode invalide: ${mode}`);
  process.exit(2);
}

if (mode === 'dry-run-fix') {
  try {
    const result = await runDryRunFix({
      repositoryRoot: path.resolve(process.cwd()),
      executionId: crypto.randomUUID()
    });
    console.log(JSON.stringify(result.report, null, 2));
  } catch (error) {
    console.error(JSON.stringify({ mode, error: error.message }, null, 2));
    process.exit(1);
  }
  process.exit(0);
}

if (mode === 'fix') {
  console.error(JSON.stringify({
    mode,
    error: 'Le mode fix nécessite une validation humaine explicite et une correction cible.',
    suggestion: 'Utiliser --mode=dry-run-fix avant toute correction réelle.'
  }, null, 2));
  process.exit(2);
}

if (mode === 'diagnostic') {
  const configured = Boolean(process.env.OPENAI_API_KEY);
  console.log(JSON.stringify({
    mode,
    node: process.version,
    constitution: 'agent/prompts/portfolio-constitution.md',
    securityGuard: 'configured',
    openAIConfigured: configured,
    model: process.env.TITAN_AI_MODEL || 'gpt-4o-mini',
    maxTokens: Number(process.env.TITAN_MAX_TOKENS || 4096),
    maxToolCalls: Number(process.env.TITAN_MAX_TOOL_CALLS || 20)
  }, null, 2));
  process.exit(0);
}

try {
  const result = await runAnalysisCycle({
    repositoryRoot: path.resolve(process.cwd()),
    executionId: crypto.randomUUID(),
    mission: 'Analyser la configuration et l architecture du portfolio sans modifier aucun fichier.'
  });
  console.log(JSON.stringify(result.report, null, 2));
} catch (error) {
  console.error(JSON.stringify({
    mode,
    error: error.message,
    note: 'Aucune modification de fichier n a ete effectuee.'
  }, null, 2));
  process.exit(1);
}
