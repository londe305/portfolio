import { createAgentContext } from '../core/constitution-loader.mjs';

export const codeAgent = {
  name: 'code',
  async prepareContext() {
    return createAgentContext(this.name);
  }
};
