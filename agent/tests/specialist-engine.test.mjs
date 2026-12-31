import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { specialists } from '../specialists/index.mjs';
import { validateResult } from '../core/specialist-result.mjs';
import { runAnalysisCycle, runFunctionCalling, deduplicateIssues } from '../core/orchestrator.mjs';
import { calculateHealthScore } from '../core/health-score.mjs';
import { registerCoreTools, getToolDefinitions, resetToolCallCount } from '../core/tool-registry.mjs';
import { Reporter } from '../core/reporter.mjs';

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

test('all six specialists expose the common interface and real analyses', async () => {
  assert.equal(specialists.length, 6);
  const results = await Promise.all(specialists.map(async specialist => {
    assert.equal(typeof specialist.name, 'string');
    assert.equal(typeof specialist.description, 'string');
    assert.equal(typeof specialist.prepareContext, 'function');
    assert.equal(typeof specialist.analyze, 'function');
    assert.equal(typeof specialist.validateResult, 'function');
    const context = await specialist.prepareContext({ repositoryRoot });
    return specialist.analyze(context);
  }));
  for (const result of results) assert.doesNotThrow(() => validateResult(result));
});

test('parallel orchestration isolates specialist failures', async () => {
  const code = specialists.find(specialist => specialist.name === 'code');
  const originalAnalyze = code.analyze;
  code.analyze = async () => { throw new Error('boom'); };
  try {
    const result = await runAnalysisCycle({ repositoryRoot });
    assert.equal(result.agentResults.length, 6);
    assert.equal(result.agentResults.find(item => item.agent === 'code').status, 'failed');
    assert.equal(result.agentResults.some(item => item.agent === 'language'), true);
  } finally {
    code.analyze = originalAnalyze;
  }
});

test('deduplication removes repeated issues', () => {
  const issue = {
    id: '1',
    agent: 'code',
    file: 'x.js',
    line: 1,
    description: 'same',
    evidence: 'x',
    severity: 'LOW',
    impact: 'LOW',
    recommendation: 'fix',
    confidence: 1
  };
  assert.equal(deduplicateIssues([{ issues: [issue, issue] }]).length, 1);
});

test('health score is calculated from real agent results', () => {
  const result = calculateHealthScore([{
    agent: 'code',
    status: 'completed',
    issues: [{ severity: 'HIGH' }]
  }]);
  assert.equal(result.details.code.status, 'completed');
  assert.equal(result.details.design.status, 'not_executed');
  assert.ok(result.score >= 0 && result.score <= 100);
});

test('Function Calling executes an allowed tool and continues', async () => {
  resetToolCallCount();
  registerCoreTools({ repositoryRoot, reporter: new Reporter({ executionId: 'test' }) });
  const responses = [
    {
      id: 'r1',
      output: [{
        type: 'function_call',
        call_id: 'call-1',
        name: 'inspect_repository',
        arguments: JSON.stringify({ directory: 'agent' })
      }]
    },
    {
      id: 'r2',
      output_text: 'analyse terminee'
    }
  ];
  const client = {
    async createResponse() {
      return responses.shift();
    },
    extractFunctionCalls(response) {
      return (response.output || [])
        .filter(item => item.type === 'function_call')
        .map(item => ({ callId: item.call_id, name: item.name, arguments: item.arguments }));
    },
    extractText(response) {
      return response.output_text;
    }
  };
  const result = await runFunctionCalling({
    aiClient: client,
    systemPrompt: 'system',
    initialInput: 'mission',
    tools: getToolDefinitions()
  });
  assert.equal(result.text, 'analyse terminee');
  assert.equal(result.toolCalls, 1);
});

test('Function Calling rejects unknown tools and continues with an error', async () => {
  resetToolCallCount();
  registerCoreTools({ repositoryRoot, reporter: new Reporter({ executionId: 'test' }) });
  const responses = [
    {
      id: 'r1',
      output: [{
        type: 'function_call',
        call_id: 'bad',
        name: 'shell',
        arguments: '{}'
      }]
    },
    {
      id: 'r2',
      output_text: 'stop'
    }
  ];
  const client = {
    async createResponse() { return responses.shift(); },
    extractFunctionCalls(response) {
      return (response.output || []).filter(item => item.type === 'function_call')
        .map(item => ({ callId: item.call_id, name: item.name, arguments: item.arguments }));
    },
    extractText(response) { return response.output_text; }
  };
  const result = await runFunctionCalling({
    aiClient: client,
    systemPrompt: 'system',
    initialInput: 'mission',
    tools: getToolDefinitions()
  });
  assert.equal(result.text, 'stop');
  assert.equal(result.toolCalls, 1);
});

test('Function Calling stops on a repeated call', async () => {
  resetToolCallCount();
  registerCoreTools({ repositoryRoot, reporter: new Reporter({ executionId: 'test' }) });
  const call = {
    type: 'function_call',
    call_id: 'repeat',
    name: 'inspect_repository',
    arguments: '{"directory":"agent"}'
  };
  const responses = [
    { id: 'r1', output: [call] },
    { id: 'r2', output: [call] }
  ];
  const client = {
    async createResponse() { return responses.shift(); },
    extractFunctionCalls(response) {
      return (response.output || []).filter(item => item.type === 'function_call')
        .map(item => ({ callId: item.call_id, name: item.name, arguments: item.arguments }));
    },
    extractText(response) { return response.output_text; }
  };
  await assert.rejects(runFunctionCalling({
    aiClient: client,
    systemPrompt: 'system',
    initialInput: 'mission',
    tools: getToolDefinitions()
  }), /Boucle/);
});

test('Function Calling stops at the configured turn limit', async () => {
  resetToolCallCount();
  registerCoreTools({ repositoryRoot, reporter: new Reporter({ executionId: 'test' }) });
  const call = {
    type: 'function_call',
    call_id: 'once',
    name: 'inspect_repository',
    arguments: '{"directory":"agent"}'
  };
  const client = {
    async createResponse() {
      return { id: 'r', output: [call] };
    },
    extractFunctionCalls(response) {
      return (response.output || []).filter(item => item.type === 'function_call')
        .map(item => ({ callId: item.call_id, name: item.name, arguments: item.arguments }));
    },
    extractText() { return ''; }
  };
  await assert.rejects(runFunctionCalling({
    aiClient: client,
    systemPrompt: 'system',
    initialInput: 'mission',
    tools: getToolDefinitions(),
    maxTurns: 1
  }), /Limite de tours/);
});
