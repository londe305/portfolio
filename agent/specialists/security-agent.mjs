import { createAgentContext } from '../core/constitution-loader.mjs';

export const securityAgent = {
  name: 'security',
  async prepareContext({ constitution, securityGuard, executionId } = {}) {
    return createAgentContext(this.name, constitution, securityGuard, executionId);
  }
};
