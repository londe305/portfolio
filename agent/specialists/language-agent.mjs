import { createAgentContext } from '../core/constitution-loader.mjs';

export const languageAgent = {
  name: 'language',
  async prepareContext({ constitution, securityGuard, executionId } = {}) {
    return createAgentContext(this.name, constitution, securityGuard, executionId);
  }
};
