import { createAgentContext } from '../core/constitution-loader.mjs';

export const designAgent = {
  name: 'design',
  async prepareContext({ constitution, securityGuard, executionId } = {}) {
    return createAgentContext(this.name, constitution, securityGuard, executionId);
  }
};
