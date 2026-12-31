import { createAgentContext } from '../core/constitution-loader.mjs';

export const languageAgent = {
  name: 'language',
  async prepareContext() {
    return createAgentContext(this.name);
  }
};
