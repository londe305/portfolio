import { createAgentContext } from '../core/constitution-loader.mjs';

export const seoAgent = {
  name: 'seo',
  async prepareContext({ constitution, securityGuard, executionId } = {}) {
    return createAgentContext(this.name, constitution, securityGuard, executionId);
  }
};
