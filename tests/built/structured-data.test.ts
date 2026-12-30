import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'node-html-parser';
import { describe, expect, it } from 'vitest';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../..');
const distDir = join(repoRoot, 'dist');

const AVAILABLE_SLUG = 'speckled-latte-mug';
const AVAILABLE_SHARE_SAVE =
  'https://karaftart.etsy.com/listing/9000000001/speckled-latte-mug';
const SOLD_OUT_WITH_PRICE_SLUG = 'olive-dip-mug';
const SOLD_OUT_NO_PRICE_SLUG = 'oat-stoneware-saucer';
const MADE_TO_ORDER_SLUG = 'honey-espresso-cup';
const MATURE_SLUG = 'synthetic-mature-cup';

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

const COLLECTION_PATHS = [
  'mugs/index.html',
  'cups/index.html',
  'plates/index.html',
] as const;

interface JsonLdNode {
  '@type'?: string;
  '@context'?: string;
  name?: string;
  description?: string;
  url?: string;
  image?: unknown;
  brand?: { '@type'?: string; name?: string };
  offers?: {
    '@type'?: string;
    url?: string;
    price?: number | string;
    priceCurrency?: string;
    availability?: string;
    seller?: { '@type'?: string; name?: string };
  };
  mainEntity?: Array<{
    '@type'?: string;
    name?: string;
    acceptedAnswer?: { '@type'?: string; text?: string };
  }>;
  sameAs?: string[];
  logo?: unknown;
}

function collectHtmlFiles(directory: string): string[] {
  const files: string[] = [];

  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectHtmlFiles(path));
      continue;
    }
    if (entry.name.endsWith('.html')) {
      files.push(path);
    }
  }

  return files.sort();
}

function readHtml(relativePath: string) {
  const html = readFileSync(join(distDir, relativePath), 'utf8');
  return { html, root: parse(html) };
}

function jsonLdScripts(root: ReturnType<typeof parse>) {
  return root.querySelectorAll('script[type="application/ld+json"]');
}

function parseJsonLd(root: ReturnType<typeof parse>): JsonLdNode[] {
  return jsonLdScripts(root).map((script) => {
    expect(script.innerHTML).not.toContain('<');
    return JSON.parse(script.innerHTML) as JsonLdNode;
  });
}

function jsonLdOfType(root: ReturnType<typeof parse>, type: string): JsonLdNode[] {
  return parseJsonLd(root).filter((node) => node['@type'] === type);
}

function visiblePriceValue(text: string): number {
  const match = text.replace(/,/g, '').match(/(\d+(?:\.\d+)?)/);
  if (!match?.[1]) {
    throw new Error(`Could not parse a visible price from "${text}"`);
  }
  return Number(match[1]);
}

function absoluteAssetUrl(src: string): string {
  return new URL(src, 'https://karaft.art').href;
}

describe('built structured data', () => {
  it('parses JSON-LD on every built page and escapes < in script bodies', () => {
    const pages = collectHtmlFiles(distDir);
    expect(pages.length).toBeGreaterThan(0);

    for (const page of pages) {
      const html = readFileSync(page, 'utf8');
      const root = parse(html);
      const scripts = jsonLdScripts(root);
      const types = new Set<string>();

      for (const script of scripts) {
        expect(script.innerHTML, `${page} JSON-LD must escape <`).not.toContain(
          '<',
        );
        const parsed: unknown = JSON.parse(script.innerHTML);
        expect(parsed).toEqual(expect.any(Object));
        const type = (parsed as JsonLdNode)['@type'];
        expect(type, `${page} JSON-LD is missing @type`).toBeTruthy();
        expect(
          types.has(type ?? ''),
          `${page} emits more than one ${type} JSON-LD script`,
        ).toBe(false);
        types.add(type ?? '');
      }
    }
  });

  it('gives the available fixture an InStock Offer matching the visible USD price', () => {
    const { root } = readHtml(`pieces/${AVAILABLE_SLUG}/index.html`);
    const visiblePrice = root.querySelector('[data-product-price]')?.text.trim() ?? '';
    const products = jsonLdOfType(root, 'Product');

    expect(visiblePrice).toBe('$42');
    expect(root.querySelector('[data-product-price]')?.getAttribute('data-currency')).toBe(
      'USD',
    );
    expect(products).toHaveLength(1);

    const product = products[0];
    expect(product?.name).toBe(root.querySelector('h1')?.text.trim());
    expect(product?.offers?.['@type']).toBe('Offer');
    expect(product?.offers?.availability).toBe('https://schema.org/InStock');
    expect(product?.offers?.priceCurrency).toBe('USD');
    expect(Number(product?.offers?.price)).toBe(visiblePriceValue(visiblePrice));
    expect(product?.offers?.url).toBe(AVAILABLE_SHARE_SAVE);
    expect(product?.brand).toEqual({
      '@type': 'Organization',
      name: 'Karaft Art',
    });
    expect(product?.offers?.seller).toEqual({
      '@type': 'Organization',
      name: 'Karaft Art',
    });
    expect(JSON.stringify(product)).not.toMatch(/"name":"Etsy"/);
  });

  it('omits Offer on the sold-out fixture that has no public price', () => {
    const { root } = readHtml(`pieces/${SOLD_OUT_NO_PRICE_SLUG}/index.html`);
    const products = jsonLdOfType(root, 'Product');

    expect(root.querySelector('[data-product-price]')).toBeNull();
    expect(products).toHaveLength(1);
    expect(products[0]?.offers).toBeUndefined();
    expect(JSON.stringify(products[0])).not.toContain('"Offer"');
  });

  it('emits OutOfStock for a sold-out fixture that still shows a price', () => {
    const { root } = readHtml(`pieces/${SOLD_OUT_WITH_PRICE_SLUG}/index.html`);
    const visiblePrice = root.querySelector('[data-product-price]')?.text.trim() ?? '';
    const product = jsonLdOfType(root, 'Product')[0];

    expect(visiblePrice).toBe('$44');
    expect(product?.offers?.availability).toBe('https://schema.org/OutOfStock');
    expect(Number(product?.offers?.price)).toBe(visiblePriceValue(visiblePrice));
    expect(product?.offers?.priceCurrency).toBe('USD');
  });

  it('uses MadeToOrder for the made-to-order fixture', () => {
    const { root } = readHtml(`pieces/${MADE_TO_ORDER_SLUG}/index.html`);
    const product = jsonLdOfType(root, 'Product')[0];
    expect(root.querySelector('[data-product-pill]')?.text.trim()).toBe(
      '• Made to Order on Etsy',
    );
    expect(product?.offers?.availability).toBe(
      'https://schema.org/MadeToOrder',
    );
  });

  it.each(PUBLISHED_SLUGS)(
    '%s Offer price equals the visible price when a price is shown',
    (slug) => {
      const { root } = readHtml(`pieces/${slug}/index.html`);
      const priceNode = root.querySelector('[data-product-price]');
      const product = jsonLdOfType(root, 'Product')[0];

      expect(product?.name).toBe(root.querySelector('h1')?.text.trim());
      expect(product?.url).toBe(`https://karaft.art/pieces/${slug}/`);

      if (!priceNode) {
        expect(product?.offers).toBeUndefined();
        return;
      }

      const visiblePrice = priceNode.text.trim();
      expect(product?.offers).toBeTruthy();
      expect(Number(product?.offers?.price)).toBe(visiblePriceValue(visiblePrice));
      expect(product?.offers?.priceCurrency).toBe(
        priceNode.getAttribute('data-currency'),
      );
    },
  );

  it('omits the image property on the mature fixture page', () => {
    const { html, root } = readHtml(`pieces/${MATURE_SLUG}/index.html`);
    const product = jsonLdOfType(root, 'Product')[0];

    expect(root.querySelector('[data-product-page]')?.getAttribute('data-mature')).toBe(
      'true',
    );
    expect(product?.image).toBeUndefined();
    expect(JSON.stringify(product)).not.toContain('9100000101');
    expect(html).toContain('data-media-gallery');
  });

  it.each(PUBLISHED_SLUGS.filter((slug) => slug !== MATURE_SLUG))(
    '%s JSON-LD images match the gallery photos actually rendered',
    (slug) => {
      const { root } = readHtml(`pieces/${slug}/index.html`);
      const product = jsonLdOfType(root, 'Product')[0];
      const rendered = root
        .querySelectorAll('[data-media-gallery] [data-gallery-kind="image"] img')
        .map((image) => absoluteAssetUrl(image.getAttribute('src') ?? ''));

      expect(rendered.length).toBeGreaterThan(0);
      expect(product?.image).toEqual(rendered);
    },
  );

  it.each(COLLECTION_PATHS)(
    '%s FAQPage questions and answers exactly match the visible FAQs',
    (relativePath) => {
      const { root } = readHtml(relativePath);
      const faqPages = jsonLdOfType(root, 'FAQPage');
      const visible = root.querySelectorAll('[data-faq-accordion] details.faq__item').map(
        (item) => ({
          question: item.querySelector('.faq__question')?.text.trim() ?? '',
          answer: item.querySelector('.faq__answer')?.text.trim() ?? '',
        }),
      );

      expect(visible.length).toBeGreaterThan(0);
      expect(faqPages).toHaveLength(1);
      expect(
        faqPages[0]?.mainEntity?.map((entry) => ({
          question: entry.name,
          answer: entry.acceptedAnswer?.text,
        })),
      ).toEqual(visible);
    },
  );

  it('emits Organization JSON-LD on the home page without a logo', () => {
    const { root } = readHtml('index.html');
    const organizations = jsonLdOfType(root, 'Organization');

    expect(organizations).toHaveLength(1);
    expect(organizations[0]).toEqual({
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: 'Karaft Art',
      url: 'https://karaft.art/',
      sameAs: ['https://karaftart.etsy.com'],
    });
    expect(organizations[0]).not.toHaveProperty('logo');
  });

  it('never names Etsy as brand, seller, or manufacturer in Product JSON-LD', () => {
    for (const slug of PUBLISHED_SLUGS) {
      const { root } = readHtml(`pieces/${slug}/index.html`);
      const product = jsonLdOfType(root, 'Product')[0];
      const serialized = JSON.stringify(product);

      expect(product?.brand?.name).toBe('Karaft Art');
      if (product?.offers) {
        expect(product.offers.seller?.name).toBe('Karaft Art');
      }
      expect(serialized).not.toMatch(/"manufacturer"/);
      expect(serialized).not.toMatch(/aggregateRating|"review"|gtin|"sku"/);
    }
  });
});
