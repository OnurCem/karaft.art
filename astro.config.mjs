// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

/**
 * Astro ignores pages whose path segments start with `_`, so the temporary
 * style guide is injected at `/_styleguide/` from a public source file.
 */
/** @returns {import('astro').AstroIntegration} */
function internalPages() {
  return {
    name: 'karaft-internal-pages',
    hooks: {
      'astro:config:setup': ({ injectRoute }) => {
        injectRoute({
          pattern: '/_styleguide',
          entrypoint: './src/internal/styleguide.astro',
        });
      },
    },
  };
}

// https://astro.build/config
export default defineConfig({
  site: 'https://karaft.art',
  trailingSlash: 'always',
  build: {
    format: 'directory',
  },
  integrations: [
    internalPages(),
    sitemap({
      filter: (page) => !new URL(page).pathname.startsWith('/_'),
    }),
  ],
});
