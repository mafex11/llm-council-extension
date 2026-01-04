import { defineConfig } from 'wxt';

export default defineConfig({
  manifest: {
    name: 'LLM Council',
    version: '1.0.0',
    permissions: ['tabs', 'scripting', 'storage', 'activeTab'],
    host_permissions: [
      'https://chatgpt.com/*',
      'https://perplexity.ai/*',
      'https://gemini.google.com/*',
    ],
  },
});
