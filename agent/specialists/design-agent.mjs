import { createAgentContext } from '../core/constitution-loader.mjs';

export const designAgent = {
  name: 'design',
  async prepareContext() {
    return createAgentContext(this.name);
  }
};
