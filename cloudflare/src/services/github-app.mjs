export class GitHubAppService {
  constructor({ fetchImpl = globalThis.fetch, appId, privateKey }) {
    this.fetchImpl = fetchImpl;
    this.appId = appId;
    this.privateKey = privateKey;
  }

  async getInstallationToken() {
    if (!this.appId || !this.privateKey) {
      const error = new Error('GitHub App non configurée.');
      error.status = 503;
      throw error;
    }
    throw new Error('Création du JWT GitHub App non implémentée dans cette phase locale.');
  }
}
