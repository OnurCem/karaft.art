// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

/**
 * Astro ignores pages whose path segments start with `_`, so temporary
 * internal pages are injected from `src/internal/`.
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
        injectRoute({
          pattern: '/_pieces',
          entrypoint: './src/internal/pieces.astro',
        });
        injectRoute({
          pattern: '/_sandbox',
          entrypoint: './src/internal/sandbox.astro',
        });
        injectRoute({
          pattern: '/_sandbox/cards',
          entrypoint: './src/internal/sandbox-cards.astro',
        });
        injectRoute({
          pattern: '/_sandbox/gallery',
          entrypoint: './src/internal/sandbox-gallery.astro',
        });
        injectRoute({
          pattern: '/_sandbox/care-pairs',
          entrypoint: './src/internal/sandbox-care-pairs.astro',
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
      filter: (page) => {
        const pathname = new URL(page).pathname;
        if (pathname.startsWith('/_')) {
          return false;
        }
        // The 404 document is not a public route.
        return (
          pathname !== '/404' &&
          pathname !== '/404/' &&
          pathname !== '/404.html'
        );
      },
    }),
  ],
});
