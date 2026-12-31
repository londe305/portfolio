import { createAgentContext } from '../core/constitution-loader.mjs';

export const cyberwatchAgent = {
  name: 'cyberwatch',
  async prepareContext() {
    return createAgentContext(this.name);
  }
};
