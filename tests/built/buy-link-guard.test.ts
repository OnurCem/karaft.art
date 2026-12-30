import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'node-html-parser';
import { describe, expect, it } from 'vitest';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../..');
const distDir = join(repoRoot, 'dist');
const piecesDir = join(repoRoot, 'src/content/pieces');
const piecesDistDir = join(distDir, 'pieces');

const LISTING_PATH_PATTERN = /\/listing\/(\d+)(?:\/|$)/;
const CANONICAL_LISTING_HREF =
  /^https:\/\/karaftart\.etsy\.com\/listing\/\d+\/[A-Za-z0-9._~-]+$/;

interface JsonLdOffer {
  url?: string;
}

interface JsonLdProduct {
  '@type'?: string;
  offers?: JsonLdOffer;
}

function overlayListingIds(): Map<string, string> {
  const ids = new Map<string, string>();
  for (const filename of readdirSync(piecesDir).filter((name) => name.endsWith('.md'))) {
    const raw = readFileSync(join(piecesDir, filename), 'utf8');
    const match = /etsyListingId:\s*"(\d+)"/.exec(raw);
    if (!match?.[1]) {
      throw new Error(`Overlay ${filename} is missing etsyListingId.`);
    }
    ids.set(filename.replace(/\.md$/, ''), match[1]);
  }
  return ids;
}

function listingIdFromBuyUrl(href: string): string | null {
  try {
    return LISTING_PATH_PATTERN.exec(new URL(href).pathname)?.[1] ?? null;
  } catch {
    return null;
  }
}

describe('built buy links match each piece listing ID', () => {
  it('keeps every rendered Buy href and JSON-LD offer url on the page listing', () => {
    expect(existsSync(distDir), 'dist/ is missing; run npm run build').toBe(true);
    const listingIds = overlayListingIds();
    const published = readdirSync(piecesDistDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();

    expect(published.length).toBeGreaterThan(0);

    for (const slug of published) {
      const listingId = listingIds.get(slug);
      expect(listingId, `${slug} has no overlay listing ID`).toBeTruthy();

      const htmlPath = join(piecesDistDir, slug, 'index.html');
      expect(existsSync(htmlPath), `${slug} product page is missing`).toBe(true);
      const root = parse(readFileSync(htmlPath, 'utf8'));

      const availability = root
        .querySelector('[data-product-page]')
        ?.getAttribute('data-availability');
      const purchasable =
        availability === 'available' || availability === 'made-to-order';
      const buyLinks = root
        .querySelectorAll('a')
        .filter((link) => /buy on etsy/i.test(link.text));

      if (purchasable) {
        expect(
          buyLinks.length,
          `${slug} is purchasable and must render a Buy link`,
        ).toBeGreaterThan(0);
      }

      for (const link of buyLinks) {
        const href = link.getAttribute('href') ?? '';
        expect(
          listingIdFromBuyUrl(href),
          `${slug} Buy href ${href} must contain listing ID ${listingId}`,
        ).toBe(listingId);
        expect(
          href,
          `${slug} Buy href ${href} must be the canonical listing URL`,
        ).toMatch(CANONICAL_LISTING_HREF);
      }

      for (const script of root.querySelectorAll(
        'script[type="application/ld+json"]',
      )) {
        const parsed = JSON.parse(script.innerHTML) as JsonLdProduct;
        if (parsed['@type'] !== 'Product' || !parsed.offers?.url) {
          continue;
        }
        expect(
          listingIdFromBuyUrl(parsed.offers.url),
          `${slug} JSON-LD offer url ${parsed.offers.url} must contain listing ID ${listingId}`,
        ).toBe(listingId);
      }
    }
  });
});
