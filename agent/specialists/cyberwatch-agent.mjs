import { createAgentContext } from '../core/constitution-loader.mjs';

export const cyberwatchAgent = {
  name: 'cyberwatch',
  async prepareContext({ constitution, securityGuard, executionId } = {}) {
    return createAgentContext(this.name, constitution, securityGuard, executionId);
  }
};
