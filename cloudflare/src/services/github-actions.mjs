export class GitHubActionsService {
  constructor({ fetchImpl = globalThis.fetch, dispatchUrl, token }) {
    this.fetchImpl = fetchImpl;
    this.dispatchUrl = dispatchUrl;
    this.token = token;
  }

  async dispatch(payload) {
    if (!payload || !['audit', 'diagnostic', 'dry-run-fix'].includes(payload.action)) {
      const error = new Error('Action GitHub Actions non autorisée.');
      error.status = 400;
      throw error;
    }
    if (!payload.executionId || typeof payload.executionId !== 'string') {
      const error = new Error('executionId requis.');
      error.status = 400;
      throw error;
    }
    if (!this.dispatchUrl || !this.token) {
      const error = new Error('GitHub Actions non configuré.');
      error.status = 503;
      throw error;
    }
    const response = await this.fetchImpl(this.dispatchUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });
    if (!response.ok) throw new Error(`GitHub Actions HTTP ${response.status}`);
    return { dispatched: true };
  }
}
