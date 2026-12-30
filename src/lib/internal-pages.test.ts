import { describe, expect, it } from 'vitest';
import {
  INTERNAL_OUTPUT_DIRS,
  INTERNAL_PAGE_ROUTES,
  INTERNAL_SITEMAP_MARKERS,
} from './internal-pages';

describe('internal page routes', () => {
  it('covers every sandbox, styleguide, and pieces review page', () => {
    expect(INTERNAL_PAGE_ROUTES.map((route) => route.pattern)).toEqual([
      '/_styleguide',
      '/_pieces',
      '/_sandbox',
      '/_sandbox/cards',
      '/_sandbox/gallery',
      '/_sandbox/care-pairs',
    ]);
    expect(INTERNAL_OUTPUT_DIRS).toEqual(['_sandbox', '_styleguide', '_pieces']);
    expect(INTERNAL_SITEMAP_MARKERS).toEqual([
      '_sandbox',
      '_styleguide',
      '_pieces',
    ]);
  });
});
