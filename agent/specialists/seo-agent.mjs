import { createAgentContext } from '../core/constitution-loader.mjs';

export const seoAgent = {
  name: 'seo',
  async prepareContext() {
    return createAgentContext(this.name);
  }
};
