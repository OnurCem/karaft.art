/**
 * Temporary design-review routes injected from `src/internal/`.
 * Astro ignores `_` path segments under `src/pages/`, so these stay out of
 * the filesystem router and are registered only by the config integration.
 */
export const INTERNAL_PAGE_ROUTES = [
  {
    pattern: '/_styleguide',
    entrypoint: './src/internal/styleguide.astro',
    output: '_styleguide/index.html',
  },
  {
    pattern: '/_pieces',
    entrypoint: './src/internal/pieces.astro',
    output: '_pieces/index.html',
  },
  {
    pattern: '/_sandbox',
    entrypoint: './src/internal/sandbox.astro',
    output: '_sandbox/index.html',
  },
  {
    pattern: '/_sandbox/cards',
    entrypoint: './src/internal/sandbox-cards.astro',
    output: '_sandbox/cards/index.html',
  },
  {
    pattern: '/_sandbox/gallery',
    entrypoint: './src/internal/sandbox-gallery.astro',
    output: '_sandbox/gallery/index.html',
  },
  {
    pattern: '/_sandbox/care-pairs',
    entrypoint: './src/internal/sandbox-care-pairs.astro',
    output: '_sandbox/care-pairs/index.html',
  },
] as const;

export const INTERNAL_OUTPUT_DIRS = ['_sandbox', '_styleguide', '_pieces'] as const;

export const INTERNAL_SITEMAP_MARKERS = [
  '_sandbox',
  '_styleguide',
  '_pieces',
] as const;
