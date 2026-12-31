export class PullRequestManager {
  constructor({
    fetchImpl = globalThis.fetch,
    apiToken = process.env.GITHUB_APP_TOKEN,
    repository = process.env.GITHUB_REPOSITORY,
    apiBase = 'https://api.github.com'
  } = {}) {
    this.fetchImpl = fetchImpl;
    this.apiToken = apiToken;
    this.repository = repository;
    this.apiBase = apiBase;
  }

  prepare({ branch, title, issue, tests, risk }) {
    return {
      title,
      head: branch,
      body: [
        `## Problème`,
        issue.description,
        '',
        `## Fichier`,
        issue.file,
        '',
        `## Risque`,
        risk,
        '',
        `## Tests`,
        tests.passed ? 'Tous les tests sélectionnés ont réussi.' : 'Tests en échec.'
      ].join('\n')
    };
  }

  async create(prepared) {
    if (!this.apiToken || !this.repository) throw new Error('GITHUB_APP_TOKEN ou GITHUB_REPOSITORY absent.');
    const response = await this.fetchImpl(`${this.apiBase}/repos/${this.repository}/pulls`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiToken}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        title: prepared.title,
        head: prepared.head,
        base: 'main',
        body: prepared.body
      })
    });
    if (!response.ok) throw new Error(`GitHub API HTTP ${response.status}`);
    return response.json();
  }
}
