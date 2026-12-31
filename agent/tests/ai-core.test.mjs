import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { AIClient } from '../core/ai-client.mjs';
import { createMissionPlan } from '../core/planner.mjs';
import { classifyDecision } from '../core/decision-engine.mjs';
import { Reporter } from '../core/reporter.mjs';
import { registerCoreTools, executeTool, resetToolCallCount } from '../core/tool-registry.mjs';
import { runAnalysisCycle } from '../core/orchestrator.mjs';

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

test('AI client rejects a missing key', () => {
  const client = new AIClient({ apiKey: null, fetchImpl: async () => ({}) });
  assert.throws(() => client.assertConfigured(), /OPENAI_API_KEY/);
});

test('AI client handles API errors', async () => {
  const client = new AIClient({
    apiKey: 'test',
    fetchImpl: async () => ({ ok: false, status: 400 }),
    maxRetries: 0
  });
  await assert.rejects(client.createResponse({
    systemPrompt: 'system',
    userPrompt: 'user'
  }), /HTTP 400/);
});

test('AI client extracts a valid response', async () => {
  const client = new AIClient({
    apiKey: 'test',
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({ output_text: 'synthèse' })
    })
  });
  const response = await client.createResponse({
    systemPrompt: 'system',
    userPrompt: 'user'
  });
  assert.equal(client.extractText(response), 'synthèse');
});

test('invalid AI responses are rejected', async () => {
  const client = new AIClient({
    apiKey: 'test',
    fetchImpl: async () => ({ ok: true, json: async () => ({ output: [] }) })
  });
  const response = await client.createResponse({
    systemPrompt: 'system',
    userPrompt: 'user'
  });
  assert.throws(() => client.extractText(response), /aucun texte/i);
});

test('planner selects language specialist for translation mission', () => {
  const plan = createMissionPlan('Verifier que les traductions françaises et anglaises sont coherentes.');
  assert.deepEqual(plan.specialists, ['language']);
  assert.equal(plan.risk, 'LOW');
});

test('decision engine applies deterministic security risk', () => {
  assert.equal(classifyDecision({ securitySensitive: true }), 'CRITICAL');
  assert.equal(classifyDecision({ severity: 'LOW' }), 'LOW');
});

test('reporter generates a structured report', () => {
  const report = new Reporter({ executionId: 'test-run' }).publish({
    mission: 'audit',
    agents: ['code'],
    result: 'completed'
  });
  assert.equal(report.executionId, 'test-run');
  assert.equal(report.result, 'completed');
  assert.ok(report.date);
  assert.ok(report.durationMs >= 0);
});

test('tool registry limits calls and forbids arbitrary tools', async () => {
  resetToolCallCount();
  registerCoreTools({ repositoryRoot, reporter: new Reporter({ executionId: 'test' }) });
  await assert.rejects(executeTool('shell', {}, { maxCalls: 1 }), /outil interdit/i);
  await assert.rejects(executeTool('unknown', {}, { maxCalls: 1 }), /outil interdit/i);
});

test('orchestrator uses mocked AI and does not write', async () => {
  const fakeAI = {
    assertConfigured() {},
    async createResponse() {
      return { output_text: 'synthèse test', usage: { input_tokens: 1 } };
    },
    extractText(response) {
      return response.output_text;
    }
  };
  const result = await runAnalysisCycle({
    repositoryRoot,
    mission: 'Verifier les traductions.',
    aiClient: fakeAI
  });
  assert.equal(result.constitutionLoaded, true);
  assert.equal(result.aiSummary, 'synthèse test');
  assert.equal(result.plan.specialists[0], 'language');
});
