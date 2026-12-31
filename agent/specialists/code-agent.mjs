import { createAgentContext } from '../core/constitution-loader.mjs';

export const codeAgent = {
  name: 'code',
  async prepareContext({ constitution, securityGuard, executionId } = {}) {
    return createAgentContext(this.name, constitution, securityGuard, executionId);
  }
};
