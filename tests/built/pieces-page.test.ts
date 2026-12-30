import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'node-html-parser';
import { describe, expect, it } from 'vitest';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const piecesHtmlPath = path.join(projectRoot, 'dist/_pieces/index.html');
const sitemapPath = path.join(projectRoot, 'dist/sitemap-0.xml');

const EXPECTED_PIECES = [
  { slug: 'clay-tumbler', label: 'Available' },
  { slug: 'honey-espresso-cup', label: 'Made to Order' },
  { slug: 'oat-stoneware-saucer', label: 'Sold Out' },
  { slug: 'olive-dip-mug', label: 'Sold Out' },
  { slug: 'pairs-demo-cup', label: 'Available' },
  { slug: 'sage-side-plate', label: 'Available' },
  { slug: 'salt-tea-cup', label: 'Available' },
  { slug: 'sold-out-sort-cup', label: 'Sold Out' },
  { slug: 'speckled-latte-mug', label: 'Available' },
  { slug: 'synthetic-mature-cup', label: 'Available' },
  { slug: 'umber-coffee-mug', label: 'Available' },
] as const;

describe('/_pieces/ built output', () => {
  it('lists exactly the expected fixture pieces with their states', () => {
    expect(existsSync(piecesHtmlPath), 'dist/_pieces/index.html is missing; run npm run build').toBe(
      true,
    );

    const html = readFileSync(piecesHtmlPath, 'utf8');
    const root = parse(html);
    const items = root.querySelectorAll('[data-piece-slug]');
    const listed = items.map((item) => ({
      slug: item.getAttribute('data-piece-slug'),
      label: item.getAttribute('data-availability-label'),
    }));

    expect(listed).toEqual([...EXPECTED_PIECES]);
    const mature = root.querySelector('[data-piece-slug="synthetic-mature-cup"]');
    expect(mature?.getAttribute('data-mature')).toBe('true');
    expect(mature?.querySelector('a')?.getAttribute('href')).toBe(
      'https://karaftart.etsy.com/listing/9000000010/synthetic-mature-cup',
    );
    expect(html).not.toContain('linen-dinner-plate');
    expect(html).not.toContain('synthetic-unlisted-cup');
    expect(html).not.toContain('9000000009');
    expect(root.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe(
      'noindex',
    );
  });

  it('contains non-3:2 fixture media instead of cropping it', () => {
    const html = readFileSync(piecesHtmlPath, 'utf8');
    const root = parse(html);
    const umber = root.querySelector('[data-piece-slug="umber-coffee-mug"] img');

    expect(umber).toBeTruthy();
    expect(umber?.getAttribute('width')).toBe('1200');
    expect(umber?.getAttribute('height')).toBe('900');
    expect(html).toContain('object-fit:contain');
  });

  it('excludes /_pieces/ from the sitemap', () => {
    expect(existsSync(sitemapPath)).toBe(true);
    const sitemap = readFileSync(sitemapPath, 'utf8');
    expect(sitemap).not.toContain('/_pieces');
  });
});
