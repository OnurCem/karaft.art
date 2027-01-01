// @ts-check
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { INTERNAL_PAGE_ROUTES } from './src/lib/internal-pages.ts';
import { isKaraftProductionBuild } from './src/lib/legal.ts';
import {
  assertKaraftPreviewBuildMode,
  isKaraftPreviewBuild,
  PREVIEW_BASE_PATH,
  PREVIEW_SITE_ORIGIN,
} from './src/lib/preview.ts';

assertKaraftPreviewBuildMode();
const previewBuild = isKaraftPreviewBuild();
const previewLayoutPath = fileURLToPath(
  new URL('./src/layouts/PreviewLayout.astro', import.meta.url),
);

/**
 * Preview builds swap in PreviewLayout so banner and preview-only CSS never
 * enter the default or production HTML.
 * @returns {import('astro').AstroIntegration}
 */
function previewLayoutAlias() {
  return {
    name: 'karaft-preview-layout',
    hooks: {
      'astro:config:setup': ({ updateConfig }) => {
        if (!previewBuild) {
          return;
        }
        updateConfig({
          vite: {
            plugins: [
              {
                name: 'karaft-preview-layout-alias',
                enforce: 'pre',
                resolveId(source) {
                  if (
                    source === './BaseLayout.astro' ||
                    source.endsWith('/BaseLayout.astro')
                  ) {
                    return previewLayoutPath;
                  }
                  return undefined;
                },
              },
            ],
          },
        });
      },
    },
  };
}

/**
 * Astro ignores pages whose path segments start with `_`, so temporary
 * internal pages are injected from `src/internal/`.
 *
 * Production builds (`KARAFT_PRODUCTION=true|1` or `PROD=true|1`) skip
 * injection so those pages are never evaluated or written to `dist/`.
 * Dev and `npm run build` keep them for design review.
 */
/** @returns {import('astro').AstroIntegration} */
function internalPages() {
  return {
    name: 'karaft-internal-pages',
    hooks: {
      'astro:config:setup': ({ injectRoute }) => {
        if (isKaraftProductionBuild() || isKaraftPreviewBuild()) {
          return;
        }

        for (const route of INTERNAL_PAGE_ROUTES) {
          injectRoute({
            pattern: route.pattern,
            entrypoint: route.entrypoint,
          });
        }
      },
    },
  };
}

// https://astro.build/config
export default defineConfig({
  site: previewBuild ? PREVIEW_SITE_ORIGIN : 'https://karaft.art',
  base: previewBuild ? `${PREVIEW_BASE_PATH}/` : '/',
  trailingSlash: 'always',
  build: {
    format: 'directory',
    // Inline CSS so first paint does not wait on extra stylesheet requests.
    inlineStylesheets: 'always',
  },
  integrations: [
    previewLayoutAlias(),
    internalPages(),
    ...(previewBuild
      ? []
      : [
          sitemap({
            filter: (page) => {
              const pathname = new URL(page).pathname;
              // Keep temporary review routes out of every sitemap, including
              // non-production builds that still emit those pages with noindex.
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
        ]),
  ],
});
