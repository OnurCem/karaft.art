import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'node-html-parser';
import { describe, expect, it } from 'vitest';
import { ETSY_TRADEMARK_NOTICE } from '../../src/lib/site';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../..');
const distDir = join(repoRoot, 'dist');
const piecesDistDir = join(distDir, 'pieces');

const PUBLISHED_SLUGS = [
  'clay-tumbler',
  'honey-espresso-cup',
  'oat-stoneware-saucer',
  'olive-dip-mug',
  'pairs-demo-cup',
  'sage-side-plate',
  'salt-tea-cup',
  'sold-out-sort-cup',
  'speckled-latte-mug',
  'synthetic-mature-cup',
  'umber-coffee-mug',
] as const;

const AVAILABLE_SLUG = 'speckled-latte-mug';
const AVAILABLE_SHARE_SAVE =
  'https://karaftart.etsy.com/listing/9000000001/speckled-latte-mug';
const SOLD_OUT_SLUG = 'olive-dip-mug';
const SOLD_OUT_NO_PRICE_SLUG = 'oat-stoneware-saucer';
const MATURE_SLUG = 'synthetic-mature-cup';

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

function readPiece(slug: string) {
  const htmlPath = join(piecesDistDir, slug, 'index.html');
  expect(existsSync(htmlPath), `${slug} product page is missing; run npm run build`).toBe(
    true,
  );
  const html = readFileSync(htmlPath, 'utf8');
  return { html, root: parse(html) };
}

function buyLinks(root: ReturnType<typeof parse>) {
  return root.querySelectorAll('a').filter((link) => /buy/i.test(link.text));
}

describe('built product detail pages', () => {
  it('publishes a detail page for every fixture piece and omits the retired slug', () => {
    for (const slug of PUBLISHED_SLUGS) {
      expect(existsSync(join(piecesDistDir, slug, 'index.html'))).toBe(true);
    }
    expect(existsSync(join(piecesDistDir, 'linen-dinner-plate', 'index.html'))).toBe(
      false,
    );
  });

  it('renders the available fixture CTA as a plain Share & Save link with rel and target', () => {
    const { html, root } = readPiece(AVAILABLE_SLUG);
    const cta = root.querySelector('[data-product-cta] a');

    expect(cta).toBeTruthy();
    expect(cta?.text.replace(/\s+/g, ' ').trim()).toMatch(/^Buy on Etsy/);
    expect(cta?.getAttribute('href')).toBe(AVAILABLE_SHARE_SAVE);
    expect(cta?.getAttribute('target')).toBe('_blank');
    expect(cta?.getAttribute('rel')).toBe('noopener');

    const href = cta?.getAttribute('href') ?? '';
    const url = new URL(href);
    expect(url.protocol).toBe('https:');
    expect(url.hostname).toBe('karaftart.etsy.com');
    expect(url.username).toBe('');
    expect(url.password).toBe('');
    expect(url.port).toBe('');
    expect(url.search).toBe('');
    expect(href).not.toMatch(/www\.etsy\.com/);
    expect(html).not.toMatch(/http-equiv=["']refresh["']/i);
    expect(cta?.tagName).toBe('A');
  });

  it('renders the sold-out fixture with View Similar to its category and no Buy link', () => {
    const { html, root } = readPiece(SOLD_OUT_SLUG);
    const cta = root.querySelector('[data-product-cta] a');

    expect(root.querySelector('[data-product-sold-out]')?.text.trim()).toBe('Sold Out');
    expect(cta?.text.replace(/\s+/g, ' ').trim()).toBe('View Similar →');
    expect(cta?.getAttribute('href')).toBe('/mugs/');
    expect(cta?.getAttribute('target') ?? null).toBeNull();
    expect(buyLinks(root)).toEqual([]);
    expect(html).not.toMatch(/Buy on Etsy/i);
    expect(root.querySelector('[data-product-pill]')).toBeNull();
    expect(root.querySelector('[data-product-price]')?.text.trim()).toBe('$44');
  });

  it('omits the price on the sold-out fixture that has no public price', () => {
    const { root } = readPiece(SOLD_OUT_NO_PRICE_SLUG);
    expect(root.querySelector('[data-product-sold-out]')?.text.trim()).toBe('Sold Out');
    expect(root.querySelector('[data-product-price]')).toBeNull();
    expect(root.querySelector('[data-product-cta] a')?.getAttribute('href')).toBe(
      '/plates/',
    );
    expect(buyLinks(root)).toEqual([]);
  });

  it.each(PUBLISHED_SLUGS)(
    '%s has a unique title, meta description, canonical, and trademark notice',
    (slug) => {
      const { root } = readPiece(slug);
      const title = root.querySelector('title')?.text.trim() ?? '';
      const description =
        root.querySelector('meta[name="description"]')?.getAttribute('content')?.trim() ??
        '';
      const canonical = root.querySelector('link[rel="canonical"]')?.getAttribute('href');

      expect(root.querySelectorAll('h1')).toHaveLength(1);
      expect(root.querySelectorAll('title')).toHaveLength(1);
      expect(title.endsWith(' · Karaft Art')).toBe(true);
      expect(title.length).toBeGreaterThan(' · Karaft Art'.length);
      expect(description.length).toBeGreaterThan(0);
      expect(description).not.toMatch(/etsyListingId|careVerified/);
      expect(canonical).toBe(`https://karaft.art/pieces/${slug}/`);

      const notice = root.querySelector('footer [data-etsy-trademark-notice]');
      expect(notice?.text.trim()).toBe(ETSY_TRADEMARK_NOTICE);
    },
  );

  it('keeps product titles, descriptions, and canonicals unique', () => {
    const titles = PUBLISHED_SLUGS.map((slug) => {
      const { root } = readPiece(slug);
      return root.querySelector('title')?.text.trim();
    });
    const descriptions = PUBLISHED_SLUGS.map((slug) => {
      const { root } = readPiece(slug);
      return root.querySelector('meta[name="description"]')?.getAttribute('content');
    });
    const canonicals = PUBLISHED_SLUGS.map((slug) => {
      const { root } = readPiece(slug);
      return root.querySelector('link[rel="canonical"]')?.getAttribute('href');
    });

    expect(new Set(titles).size).toBe(PUBLISHED_SLUGS.length);
    expect(new Set(descriptions).size).toBe(PUBLISHED_SLUGS.length);
    expect(new Set(canonicals).size).toBe(PUBLISHED_SLUGS.length);
  });

  it('never uses a mature piece photo as the Open Graph image', () => {
    const { html, root } = readPiece(MATURE_SLUG);
    const ogImage = root
      .querySelector('meta[property="og:image"]')
      ?.getAttribute('content');

    expect(root.querySelector('h1')?.text.trim()).toBe('Synthetic Mature Cup');
    expect(ogImage).toBe('https://karaft.art/og-default.png');
    expect(ogImage).not.toMatch(/synthetic-mature-cup|9100000101/);
    expect(html).not.toMatch(/og:image[^>]+9100000101/);
    expect(
      root.querySelector('meta[property="og:image:alt"]')?.getAttribute('content'),
    ).toBe('Karaft Art — handmade ceramics from Izmir, Turkey');
  });

  it('shows the snapshot USD price, gallery, story, specs, care strip, and pairs on the available fixture', () => {
    const { html, root } = readPiece(AVAILABLE_SLUG);

    expect(root.querySelector('h1')?.text.trim()).toBe('Speckled Latte Mug');
    expect(root.querySelector('[data-product-subtitle]')?.text.trim()).toBe(
      'Oat Speckle · 350 ml / 11.8 US fl oz',
    );
    expect(root.querySelector('[data-product-tagline]')?.text.trim().length).toBeGreaterThan(
      0,
    );
    expect(root.querySelector('[data-product-price]')?.text.trim()).toBe('$42');
    expect(root.querySelector('[data-product-price]')?.getAttribute('data-currency')).toBe(
      'USD',
    );
    expect(root.querySelector('[data-product-pill]')?.text.trim()).toBe(
      '• In Stock on Etsy',
    );
    expect(root.querySelector('[data-media-gallery]')).toBeTruthy();
    expect(root.querySelector('[data-media-gallery]')?.getAttribute('data-has-video')).toBe(
      'true',
    );
    const firstGalleryImage = root.querySelector(
      '[data-media-gallery] [data-gallery-panel="0"] img',
    );
    expect(firstGalleryImage?.getAttribute('loading')).toBe('eager');
    expect(firstGalleryImage?.getAttribute('fetchpriority')).toBe('high');
    expect(root.querySelector('#story-heading')?.text.trim()).toBe('Story & feel');
    expect(root.querySelector('.product-page__story-body')?.text).toContain(
      'A rounded body settles into the palm',
    );
    expect(root.querySelector('.product-page__table')?.text).toContain('Capacity');
    expect(root.querySelector('[data-care-strip]')).toBeTruthy();
    expect(root.querySelector('[data-pairs-with]')).toBeTruthy();
    expect(
      root.querySelectorAll('[data-pairs-with] [data-product-card]').length,
    ).toBe(3);

    const css = `${collectCss(distDir)}\n${html}`;
    expect(css).toMatch(/--media-aspect:\s*3\s*\/\s*2/);
    expect(css).toMatch(
      /\.media-frame\{[^}]*aspect-ratio:\s*var\(--media-aspect\)/,
    );
  });

  it('hides care claims on a careVerified false piece and still publishes the mature page', () => {
    const unverified = readPiece('olive-dip-mug');
    expect(unverified.root.querySelector('[data-care-strip]')).toBeNull();
    expect(unverified.root.querySelector('.product-page__table')?.text).not.toMatch(
      /Food safe|Microwave safe|Dishwasher/i,
    );
    expect(unverified.root.querySelector('[data-product-tagline]')?.text).not.toMatch(
      /etsyListingId|careVerified/,
    );

    const mature = readPiece(MATURE_SLUG);
    expect(mature.root.querySelector('[data-product-page]')?.getAttribute('data-mature')).toBe(
      'true',
    );
    expect(mature.root.querySelector('[data-product-cta] a')?.getAttribute('href')).toBe(
      'https://karaftart.etsy.com/listing/9000000010/synthetic-mature-cup',
    );
  });

  it('uses the made-to-order pill and keeps the Buy on Etsy CTA', () => {
    const { root } = readPiece('honey-espresso-cup');
    expect(root.querySelector('[data-product-pill]')?.text.trim()).toBe(
      '• Made to Order on Etsy',
    );
    expect(root.querySelector('[data-product-cta] a')?.text).toMatch(/Buy on Etsy/);
  });

  it('marks the piece category as the current nav item and includes product routes in the sitemap', () => {
    const { root } = readPiece(AVAILABLE_SLUG);
    expect(
      root
        .querySelector('nav[aria-label="Primary"] a[aria-current="page"]')
        ?.getAttribute('href'),
    ).toBe('/mugs/');

    const breadcrumb = root.querySelector('nav[aria-label="Breadcrumb"]');
    expect(breadcrumb?.querySelector('a[href="/"]')?.text.trim()).toBe('Home');
    expect(breadcrumb?.querySelector('a[href="/mugs/"]')?.text.trim()).toBe('Mugs');
    expect(breadcrumb?.querySelector('[aria-current="page"]')?.text.trim()).toBe(
      'Speckled Latte Mug',
    );

    const sitemap = readFileSync(join(distDir, 'sitemap-0.xml'), 'utf8');
    expect(sitemap).toContain('https://karaft.art/pieces/speckled-latte-mug/');
    expect(sitemap).toContain('https://karaft.art/pieces/olive-dip-mug/');
    expect(sitemap).not.toContain('linen-dinner-plate');
  });

  it('does not fabricate ratings or reviews in product structured data', () => {
    for (const slug of PUBLISHED_SLUGS) {
      const { html } = readPiece(slug);
      expect(html).not.toContain('aggregateRating');
      expect(html).not.toContain('"review"');
    }
  });
});
