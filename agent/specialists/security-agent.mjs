import { createAgentContext } from '../core/constitution-loader.mjs';

export const securityAgent = {
  name: 'security',
  async prepareContext() {
    return createAgentContext(this.name);
  }
};
