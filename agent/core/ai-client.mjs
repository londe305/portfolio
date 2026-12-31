const DEFAULT_TIMEOUT_MS = 30000;
const DEFAULT_MAX_TOKENS = 4096;
const DEFAULT_MAX_RETRIES = 2;

export class AIClient {
  constructor({
    apiKey = process.env.OPENAI_API_KEY,
    model = process.env.TITAN_AI_MODEL || 'gpt-4o-mini',
    maxTokens = Number(process.env.TITAN_MAX_TOKENS || DEFAULT_MAX_TOKENS),
    timeoutMs = Number(process.env.TITAN_TIMEOUT_MS || DEFAULT_TIMEOUT_MS),
    maxRetries = DEFAULT_MAX_RETRIES,
    fetchImpl = globalThis.fetch,
    endpoint = 'https://api.openai.com/v1/responses'
  } = {}) {
    this.apiKey = apiKey;
    this.model = model;
    this.maxTokens = maxTokens;
    this.timeoutMs = timeoutMs;
    this.maxRetries = maxRetries;
    this.fetchImpl = fetchImpl;
    this.endpoint = endpoint;
  }

  assertConfigured() {
    if (!this.apiKey) throw new Error('OPENAI_API_KEY est requis.');
  }

  async createResponse({
    systemPrompt,
    userPrompt,
    input,
    previousResponseId,
    tools = [],
    maxTokens = this.maxTokens,
    signal = undefined
  }) {
    this.assertConfigured();
    if (!systemPrompt || !userPrompt) throw new TypeError('systemPrompt et userPrompt sont requis.');

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    const combinedSignal = signal
      ? AbortSignal.any([signal, controller.signal])
      : controller.signal;

    let lastError;
    try {
      for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
        try {
          const response = await this.fetchImpl(this.endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${this.apiKey}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            model: this.model,
            instructions: systemPrompt,
            input: input ?? userPrompt,
            ...(previousResponseId ? { previous_response_id: previousResponseId } : {}),
            max_output_tokens: maxTokens,
            tools
          }),
          signal: combinedSignal
          });

          if (!response.ok) {
            const error = new Error(`OpenAI API HTTP ${response.status}`);
            error.status = response.status;
            error.retryable = response.status === 429 || response.status >= 500;
            throw error;
          }

          const payload = await response.json();
          if (!payload || typeof payload !== 'object') throw new Error('Reponse OpenAI invalide.');
          return payload;
        } catch (error) {
          lastError = error;
          if (attempt >= this.maxRetries || error.name === 'AbortError' || error.retryable === false) break;
          await new Promise(resolve => setTimeout(resolve, 250 * (attempt + 1)));
        }
      }
      throw lastError;
    } finally {
      clearTimeout(timeout);
    }
  }

  extractText(response) {
    if (!response || typeof response !== 'object') throw new Error('Reponse OpenAI invalide.');
    if (typeof response.output_text === 'string') return response.output_text;
    const output = Array.isArray(response.output) ? response.output : [];
    const texts = output.flatMap(item => {
      if (!Array.isArray(item?.content)) return [];
      return item.content
        .filter(part => part?.type === 'output_text' && typeof part.text === 'string')
        .map(part => part.text);
    });
    if (!texts.length) throw new Error('La reponse OpenAI ne contient aucun texte.');
    return texts.join('\n');
  }

  extractFunctionCalls(response) {
    const output = Array.isArray(response?.output) ? response.output : [];
    return output.filter(item => item?.type === 'function_call').map(item => ({
      callId: item.call_id,
      name: item.name,
      arguments: item.arguments
    }));
  }
}
