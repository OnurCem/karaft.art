import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'node-html-parser';
import { describe, expect, it } from 'vitest';
import { ETSY_TRADEMARK_NOTICE } from '../../src/lib/site';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../..');
const distDir = join(repoRoot, 'dist');

const COLLECTIONS = [
  {
    slug: 'mugs',
    path: 'mugs/index.html',
    canonical: 'https://karaft.art/mugs/',
    title: 'Handmade stoneware mugs — Karaft Art',
    heading: 'Handmade stoneware mugs',
    breadcrumb: 'Mugs',
    faqHeading: 'Mug FAQ',
    pieces: [
      { slug: 'speckled-latte-mug', availability: 'available' },
      { slug: 'umber-coffee-mug', availability: 'available' },
      { slug: 'olive-dip-mug', availability: 'sold-out' },
    ],
  },
  {
    slug: 'cups',
    path: 'cups/index.html',
    canonical: 'https://karaft.art/cups/',
    title: 'Handmade stoneware cups — Karaft Art',
    heading: 'Handmade stoneware cups',
    breadcrumb: 'Cups',
    faqHeading: 'Cup FAQ',
    pieces: [
      { slug: 'synthetic-mature-cup', availability: 'available' },
      { slug: 'honey-espresso-cup', availability: 'made-to-order' },
      { slug: 'salt-tea-cup', availability: 'available' },
      { slug: 'pairs-demo-cup', availability: 'available' },
      { slug: 'clay-tumbler', availability: 'available' },
      { slug: 'sold-out-sort-cup', availability: 'sold-out' },
    ],
  },
  {
    slug: 'plates',
    path: 'plates/index.html',
    canonical: 'https://karaft.art/plates/',
    title: 'Handmade stoneware plates — Karaft Art',
    heading: 'Handmade stoneware plates',
    breadcrumb: 'Plates',
    faqHeading: 'Plate FAQ',
    pieces: [
      { slug: 'sage-side-plate', availability: 'available' },
      { slug: 'oat-stoneware-saucer', availability: 'sold-out' },
    ],
  },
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

function readCollection(relativePath: string) {
  const htmlPath = join(distDir, relativePath);
  expect(existsSync(htmlPath), `${relativePath} is missing; run npm run build`).toBe(
    true,
  );
  const html = readFileSync(htmlPath, 'utf8');
  return { html, root: parse(html) };
}

describe('built collection pages', () => {
  it.each(COLLECTIONS)(
    '$slug lists its fixture pieces with available pieces before sold-out pieces and a matching count',
    (collection) => {
      const { root } = readCollection(collection.path);
      const cards = root.querySelectorAll('[data-collection-grid] [data-product-card]');
      const listed = cards.map((card) => ({
        slug: card.getAttribute('data-piece-slug'),
        availability: card.getAttribute('data-availability'),
      }));

      expect(listed).toEqual([...collection.pieces]);
      expect(listed).toHaveLength(collection.pieces.length);

      const soldOutIndex = listed.findIndex(
        (piece) => piece.availability === 'sold-out',
      );
      if (soldOutIndex !== -1) {
        expect(
          listed
            .slice(soldOutIndex)
            .every((piece) => piece.availability === 'sold-out'),
        ).toBe(true);
        expect(
          listed
            .slice(0, soldOutIndex)
            .every((piece) => piece.availability !== 'sold-out'),
        ).toBe(true);
      }

      const count = root.querySelector('[data-piece-count]');
      expect(count?.getAttribute('data-piece-count')).toBe(
        String(collection.pieces.length),
      );
      expect(count?.text.trim()).toBe(`${collection.pieces.length} pieces`);
    },
  );

  it.each(COLLECTIONS)(
    '$slug has a unique title, meta description, canonical, breadcrumb, buying guide, and FAQ',
    (collection) => {
      const { root } = readCollection(collection.path);

      expect(root.querySelectorAll('h1')).toHaveLength(1);
      expect(root.querySelector('h1')?.text.trim()).toBe(collection.heading);
      expect(root.querySelectorAll('title')).toHaveLength(1);
      expect(root.querySelector('title')?.text.trim()).toBe(collection.title);

      const description = root
        .querySelector('meta[name="description"]')
        ?.getAttribute('content')
        ?.trim();
      expect(description?.length).toBeGreaterThan(0);

      const canonical = root.querySelector('link[rel="canonical"]');
      expect(canonical?.getAttribute('href')).toBe(collection.canonical);

      const breadcrumb = root.querySelector('nav[aria-label="Breadcrumb"]');
      expect(breadcrumb?.querySelector('a[href="/"]')?.text.trim()).toBe('Home');
      expect(
        breadcrumb?.querySelector('[aria-current="page"]')?.text.trim(),
      ).toBe(collection.breadcrumb);

      expect(
        root.querySelector('#collection-pieces-heading')?.text.trim(),
      ).toBe('Pieces');
      expect(root.querySelector('[data-buying-guide]')).toBeTruthy();
      expect(root.querySelectorAll('[data-buying-guide] h3')).toHaveLength(5);
      expect(root.querySelector('[data-faq-accordion] h2')?.text.trim()).toBe(
        collection.faqHeading,
      );
      expect(
        root.querySelectorAll('[data-faq-accordion] details.faq__item').length,
      ).toBeGreaterThanOrEqual(4);

      expect(
        root
          .querySelector('nav[aria-label="Primary"] a[aria-current="page"]')
          ?.getAttribute('href'),
      ).toBe(`/${collection.slug}/`);
    },
  );

  it('keeps collection titles and descriptions unique', () => {
    const titles = COLLECTIONS.map((collection) => {
      const { root } = readCollection(collection.path);
      return root.querySelector('title')?.text.trim();
    });
    const descriptions = COLLECTIONS.map((collection) => {
      const { root } = readCollection(collection.path);
      return root.querySelector('meta[name="description"]')?.getAttribute('content');
    });

    expect(new Set(titles).size).toBe(COLLECTIONS.length);
    expect(new Set(descriptions).size).toBe(COLLECTIONS.length);
  });

  it.each(COLLECTIONS)(
    '$slug footer carries the exact Etsy trademark notice',
    (collection) => {
      const { root } = readCollection(collection.path);
      const notice = root.querySelector('footer [data-etsy-trademark-notice]');
      expect(notice?.text.trim()).toBe(ETSY_TRADEMARK_NOTICE);
    },
  );

  it.each(COLLECTIONS)(
    '$slug sold-out cards keep a detail link, Sold Out in Deep Rust, and no Buy or View Similar link',
    (collection) => {
      const { html, root } = readCollection(collection.path);
      const soldOutCards = root.querySelectorAll(
        '[data-product-card][data-availability="sold-out"]',
      );

      for (const card of soldOutCards) {
        const soldOutLabel = card.querySelector('.small-accent');
        expect(soldOutLabel?.text).toContain('Sold Out');

        const cardLinks = card.querySelectorAll('a');
        expect(cardLinks).toHaveLength(1);
        expect(cardLinks[0]?.getAttribute('href')).toBe(
          `/pieces/${card.getAttribute('data-piece-slug')}/`,
        );
        expect(card.innerHTML).not.toMatch(/Buy on Etsy/i);
        expect(card.innerHTML).not.toMatch(/View Similar/i);
        expect(
          cardLinks.filter((link) => /buy/i.test(link.text)),
        ).toEqual([]);
      }

      const css = `${collectCss(distDir)}\n${html}`;
      expect(css).toMatch(
        /\.small-accent\{[^}]*color:\s*var\(--color-accent-hover\)/,
      );
      expect(css.toLowerCase()).toContain('--color-accent-hover:#8e442c');
    },
  );

  it.each(COLLECTIONS)(
    '$slug uses the default OG image and never a mature piece photo',
    (collection) => {
      const { root } = readCollection(collection.path);
      const ogImage = root
        .querySelector('meta[property="og:image"]')
        ?.getAttribute('content');
      expect(ogImage).toBe('https://karaft.art/og-default.png');
      expect(ogImage).not.toMatch(/synthetic-mature-cup|9100000101/);
    },
  );

  it('shows the mature fixture cup in the cups grid', () => {
    const { root } = readCollection('cups/index.html');
    expect(
      root.querySelector(
        '[data-collection-grid] [data-piece-slug="synthetic-mature-cup"]',
      ),
    ).toBeTruthy();
  });

  it('does not emit BreadcrumbList or ItemList JSON-LD on collection pages', () => {
    for (const collection of COLLECTIONS) {
      const { html } = readCollection(collection.path);
      expect(html).not.toContain('BreadcrumbList');
      expect(html).not.toContain('ItemList');
    }
  });

  it('keeps collection cards in 3:2 media frames', () => {
    const { html, root } = readCollection('mugs/index.html');
    const frames = root.querySelectorAll('[data-collection-grid] .media-frame');
    expect(frames.length).toBe(3);

    const css = `${collectCss(distDir)}\n${html}`;
    expect(css).toMatch(/--media-aspect:\s*3\s*\/\s*2/);
    expect(css).toMatch(
      /\.media-frame\{[^}]*aspect-ratio:\s*var\(--media-aspect\)/,
    );
  });

  it('does not publish internal collection markdown notes', () => {
    const notes = [
      'Mugs intro, buying guide, FAQ questions',
      "Original draft for Onur's review",
      'Saucers belong under Plates',
    ];

    for (const collection of COLLECTIONS) {
      const { html, root } = readCollection(collection.path);
      const description =
        root.querySelector('meta[name="description"]')?.getAttribute('content') ??
        '';
      for (const note of notes) {
        expect(html).not.toContain(note);
        expect(description).not.toContain(note);
      }
    }
  });

  it('includes the three collection routes in the sitemap', () => {
    const sitemap = readFileSync(join(distDir, 'sitemap-0.xml'), 'utf8');
    expect(sitemap).toContain('https://karaft.art/mugs/');
    expect(sitemap).toContain('https://karaft.art/cups/');
    expect(sitemap).toContain('https://karaft.art/plates/');
  });
});
