import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  srcDir: 'src',
  entrypointsDir: '../entrypoints',
  publicDir: '../public',
  vite: () => ({
    plugins: [tailwindcss() as never],
  }),
  manifest: {
    name: 'X Likes Search',
    description: 'Your personal local-first X (Twitter) likes knowledge engine with auto-browse sync, full-text search, AI Q&A, and MCP support.',
    version: '0.4.0',
    permissions: [
      'storage',
      'alarms',
      'sidePanel',
      'identity',
      'activeTab',
      'tabs',
    ],
    host_permissions: [
      'https://x.com/*',
      'https://twitter.com/*',
      'https://api.x.com/*',
      'https://api.twitter.com/*',
      'https://api.fxtwitter.com/*',
      'https://api.github.com/*',
      'https://xlikes.shameless.top/*',
    ],
    action: {
      default_title: 'X Likes Search',
    },
    side_panel: {
      default_path: 'sidepanel.html',
    },
  },
});
