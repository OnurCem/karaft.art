import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse as parseYaml } from 'yaml';
import { parse } from 'node-html-parser';
import { describe, expect, it } from 'vitest';
import {
  HOME_DOCUMENT_TITLE,
  HOME_KILN_HEADING,
  HOME_META_DESCRIPTION,
} from '../../src/lib/home';
import { ETSY_TRADEMARK_NOTICE } from '../../src/lib/site';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../..');
const distDir = join(repoRoot, 'dist');
const indexHtmlPath = join(distDir, 'index.html');
const FRONTMATTER_PATTERN = /^---\r?\n([\s\S]*?)\r?\n---/;

const MATURE_SLUG = 'synthetic-mature-cup';
const MATURE_TITLE = 'Synthetic Mature Cup';
const MATURE_LISTING_ID = '9000000010';

const EXPECTED_KILN_SLUGS = [
  'honey-espresso-cup',
  'speckled-latte-mug',
  'sage-side-plate',
  'salt-tea-cup',
  'umber-coffee-mug',
  'pairs-demo-cup',
] as const;

function collectCss(directory: string): string {
  const entries = readdirSync(directory, { withFileTypes: true });
  return entries
    .map((entry) => {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        return collectCss(path);
      }
      return entry.name.endsWith('.css') ? readFileSync(path, 'utf8') : '';
    })
    .join('\n');
}

function readHome() {
  expect(existsSync(indexHtmlPath), 'dist/index.html is missing; run npm run build').toBe(
    true,
  );
  const html = readFileSync(indexHtmlPath, 'utf8');
  return { html, root: parse(html) };
}

function readMatureOverlay() {
  const raw = readFileSync(
    join(repoRoot, 'src/content/pieces/synthetic-mature-cup.md'),
    'utf8',
  );
  const match = FRONTMATTER_PATTERN.exec(raw);
  if (!match) {
    throw new Error('Mature fixture overlay is missing YAML frontmatter.');
  }
  return parseYaml(match[1] ?? '') as {
    featured: boolean;
    mature: boolean;
    sortOrder: number;
    etsyListingId: string;
    category: string;
  };
}

function isEagerImage(image: { getAttribute(name: string): string | undefined }) {
  const loading = image.getAttribute('loading');
  return loading !== 'lazy';
}

describe('built home page', () => {
  it('has a unique title, meta description, and canonical https://karaft.art/', () => {
    const { root } = readHome();

    expect(root.querySelectorAll('h1')).toHaveLength(1);
    expect(root.querySelector('h1')?.text.replace(/\s+/g, ' ').trim()).toBe(
      'Wheel-thrown stoneware for everyday rituals.',
    );
    expect(root.querySelectorAll('title')).toHaveLength(1);
    expect(root.querySelector('title')?.text.trim()).toBe(HOME_DOCUMENT_TITLE);

    const description = root
      .querySelector('meta[name="description"]')
      ?.getAttribute('content');
    expect(description).toBe(HOME_META_DESCRIPTION);

    const canonical = root.querySelector('link[rel="canonical"]');
    expect(canonical?.getAttribute('href')).toBe('https://karaft.art/');

    const otherTitles = [
      'mugs',
      'cups',
      'plates',
      'terms',
      'privacy',
      'pieces/speckled-latte-mug',
    ].map((slug) => {
      const html = readFileSync(join(distDir, slug, 'index.html'), 'utf8');
      return parse(html).querySelector('title')?.text.trim();
    });
    expect(otherTitles).not.toContain(HOME_DOCUMENT_TITLE);
  });

  it('uses the default OG image and never a mature piece photo', () => {
    const { root } = readHome();
    const ogImage = root
      .querySelector('meta[property="og:image"]')
      ?.getAttribute('content');
    expect(ogImage).toBe('https://karaft.art/og-default.png');
    expect(ogImage).not.toMatch(/synthetic-mature-cup|9100000101/);
  });

  it('footer carries the exact Etsy trademark notice', () => {
    const { root } = readHome();
    const notice = root.querySelector('footer [data-etsy-trademark-notice]');
    expect(notice?.text.trim()).toBe(ETSY_TRADEMARK_NOTICE);
  });

  it('loads exactly one image eagerly, with high fetch priority', () => {
    const { root } = readHome();
    const images = root.querySelectorAll('img');
    expect(images.length).toBeGreaterThan(1);

    const eager = images.filter((image) => isEagerImage(image));
    expect(eager).toHaveLength(1);
    expect(eager[0]?.getAttribute('loading')).toBe('eager');
    expect(eager[0]?.getAttribute('fetchpriority')).toBe('high');
    expect(eager[0]?.closest('[data-home-hero]')).toBeTruthy();

    for (const image of images) {
      expect(image.getAttribute('width')).toMatch(/^\d+$/);
      expect(image.getAttribute('height')).toMatch(/^\d+$/);
    }
  });

  it('shows shop-by-collection cards for Mugs, Cups, and Plates', () => {
    const { root } = readHome();
    const cards = root.querySelectorAll('[data-collection-card]');
    expect(cards.map((card) => card.getAttribute('data-collection-card'))).toEqual([
      'mugs',
      'cups',
      'plates',
    ]);
    expect(cards.map((card) => card.getAttribute('href'))).toEqual([
      '/mugs/',
      '/cups/',
      '/plates/',
    ]);
    expect(cards.map((card) => card.getAttribute('data-piece-slug'))).toEqual([
      'speckled-latte-mug',
      'honey-espresso-cup',
      'sage-side-plate',
    ]);
    expect(
      root.querySelector('#home-collections-heading')?.text.trim(),
    ).toBe('Shop by collection');
  });

  it('fills Fresh from the kiln with at most six available pieces', () => {
    const { root } = readHome();
    const section = root.querySelector('[data-fresh-from-kiln]');
    expect(section).toBeTruthy();
    expect(section?.querySelector('h2')?.text.trim()).toBe(HOME_KILN_HEADING);

    const cards = section?.querySelectorAll('[data-product-card]') ?? [];
    expect(cards.length).toBeGreaterThan(0);
    expect(cards.length).toBeLessThanOrEqual(6);
    expect(cards.map((card) => card.getAttribute('data-piece-slug'))).toEqual([
      ...EXPECTED_KILN_SLUGS,
    ]);
    expect(
      cards.every((card) => card.getAttribute('data-availability') !== 'sold-out'),
    ).toBe(true);
    expect(
      cards.every((card) => {
        const availability = card.getAttribute('data-availability');
        return availability === 'available' || availability === 'made-to-order';
      }),
    ).toBe(true);
  });

  it('keeps the mature fixture off the home page even though it would qualify for each slot', () => {
    const overlay = readMatureOverlay();
    expect(overlay.mature).toBe(true);
    expect(overlay.featured).toBe(true);
    expect(overlay.sortOrder).toBe(0);
    expect(overlay.etsyListingId).toBe(MATURE_LISTING_ID);
    expect(overlay.category).toBe('cups');

    const piecesHtml = readFileSync(join(distDir, '_pieces', 'index.html'), 'utf8');
    const piecesRoot = parse(piecesHtml);
    const maturePiece = piecesRoot.querySelector(
      `[data-piece-slug="${MATURE_SLUG}"]`,
    );
    expect(maturePiece?.getAttribute('data-availability')).toBe('available');
    expect(maturePiece?.getAttribute('data-mature')).toBe('true');

    const cupsHtml = readFileSync(join(distDir, 'cups', 'index.html'), 'utf8');
    const cupsRoot = parse(cupsHtml);
    const firstCupsCard = cupsRoot.querySelector(
      '[data-collection-grid] [data-product-card]',
    );
    expect(firstCupsCard?.getAttribute('data-piece-slug')).toBe(MATURE_SLUG);

    const { html, root } = readHome();
    expect(html).not.toContain(MATURE_SLUG);
    expect(html).not.toContain(MATURE_TITLE);
    expect(html).not.toContain(MATURE_LISTING_ID);
    expect(html).not.toContain('9100000101');
    expect(root.querySelector(`[data-piece-slug="${MATURE_SLUG}"]`)).toBeNull();
    expect(
      root.querySelector(`[data-collection-card][data-piece-slug="${MATURE_SLUG}"]`),
    ).toBeNull();
    expect(
      root.querySelector(`[data-fresh-from-kiln] [data-piece-slug="${MATURE_SLUG}"]`),
    ).toBeNull();
    expect(
      root.querySelector(`[data-home-hero] [data-piece-slug="${MATURE_SLUG}"]`),
    ).toBeNull();
  });

  it('keeps hero, collection, product, and studio images in 3:2 frames', () => {
    const { html, root } = readHome();
    expect(root.querySelector('[data-home-hero] .media-frame')).toBeTruthy();
    expect(root.querySelectorAll('[data-collection-card] .media-frame')).toHaveLength(
      3,
    );
    expect(
      root.querySelectorAll('[data-fresh-from-kiln] .media-frame').length,
    ).toBeGreaterThan(0);
    expect(root.querySelector('[data-studio-teaser] .media-frame')).toBeTruthy();

    const css = `${collectCss(distDir)}\n${html}`;
    expect(css).toMatch(/--media-aspect:\s*3\s*\/\s*2/);
    expect(css).toMatch(
      /\.media-frame\{[^}]*aspect-ratio:\s*var\(--media-aspect\)/,
    );
    expect(css).toMatch(/object-fit:\s*contain/);
    expect(css).toMatch(
      /\.home-studio__link(?:\[[^\]]+\])?\{[^}]*min-block-size:\s*var\(--hit-area-min\)/,
    );
    expect(css).toMatch(
      /\.collection-card(?:\[[^\]]+\])?\{[^}]*min-block-size:\s*var\(--hit-area-min\)/,
    );
  });

  it('links Explore the Collection to mugs and Visit the studio to Studio & Care', () => {
    const { root } = readHome();
    expect(
      root.querySelector('[data-home-hero] a[href="/mugs/"]')?.text.trim(),
    ).toBe('Explore the Collection');
    expect(
      root.querySelector('[data-studio-teaser] a[href="/studio-and-care/"]')?.text.trim(),
    ).toBe('Visit the studio →');
    expect(
      root.querySelector('[data-fresh-from-kiln] a[href="/pieces/speckled-latte-mug/"]'),
    ).toBeTruthy();
    expect(root.querySelector('[data-studio-teaser] h2')?.text.trim()).toBe(
      'Made slowly, used every day.',
    );
  });

  it('keeps every Etsy href on the exact shop URL or a Share and Save listing URL', () => {
    const { root } = readHome();
    const etsyLinks = root
      .querySelectorAll('a[href]')
      .map((link) => link.getAttribute('href') ?? '')
      .filter((href) => /etsy\.com/i.test(href));

    expect(etsyLinks.length).toBeGreaterThan(0);
    for (const href of etsyLinks) {
      const url = new URL(href);
      expect(url.protocol).toBe('https:');
      expect(url.hostname).toBe('karaftart.etsy.com');
      expect(url.username).toBe('');
      expect(url.password).toBe('');
      expect(url.port).toBe('');
      expect(url.search).toBe('');
      expect(url.hash).toBe('');
      if (href === 'https://karaftart.etsy.com') {
        expect(url.pathname === '/' || url.pathname === '').toBe(true);
        continue;
      }
      expect(href).toMatch(
        /^https:\/\/karaftart\.etsy\.com\/listing\/\d+\/[a-z0-9-]+$/,
      );
    }
  });
});
