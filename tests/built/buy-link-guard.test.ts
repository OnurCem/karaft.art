import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'node-html-parser';
import { describe, expect, it } from 'vitest';
import {
  isKaraftCanonicalListingUrl,
  shareSaveListingId,
} from '../../src/lib/etsy/share-save';
import { isPurchasable } from '../../src/lib/product-page';
import type { PieceAvailability } from '../../src/lib/loaders/availability';
import { mergePieces } from '../../src/lib/loaders/merge-pieces';
import { readOverlayFiles } from '../../src/lib/loaders/overlay-files';
import {
  readSnapshotFile,
  resolveSnapshotPath,
} from '../../src/lib/loaders/snapshot';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../..');
const distDir = join(repoRoot, 'dist');
const piecesDir = join(repoRoot, 'src/content/pieces');
const piecesDistDir = join(distDir, 'pieces');

interface JsonLdOffer {
  url?: string;
}

export interface PiecePageBuyLinkCheck {
  slug: string;
  html: string;
  listingId: string;
  availability: PieceAvailability;
}

interface PublishedPieceBuyLinkSource {
  slug: string;
  listingId: string;
  availability: PieceAvailability;
}

/**
 * Same merged piece records the product pages are rendered from: snapshot
 * plus overlays, then `mergePieces`. Availability comes from that data, not
 * from DOM attributes on the built page.
 */
async function loadPublishedPieceBuyLinkSources(): Promise<
  PublishedPieceBuyLinkSource[]
> {
  const snapshot = readSnapshotFile(resolveSnapshotPath(repoRoot));
  const overlays = await readOverlayFiles(piecesDir, repoRoot);
  return mergePieces({
    snapshot,
    overlays,
    projectRoot: repoRoot,
  }).published.map((piece) => ({
    slug: piece.slug,
    listingId: piece.etsyListingId,
    availability: piece.availability,
  }));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function typeIncludes(value: unknown, typeName: string): boolean {
  if (value === typeName) {
    return true;
  }
  return Array.isArray(value) && value.includes(typeName);
}

function pushOffer(value: unknown, offers: JsonLdOffer[], seenOffers: Set<unknown>): void {
  if (Array.isArray(value)) {
    for (const item of value) {
      pushOffer(item, offers, seenOffers);
    }
    return;
  }
  if (!isRecord(value) || seenOffers.has(value)) {
    return;
  }
  seenOffers.add(value);
  offers.push(value as JsonLdOffer);
}

/**
 * Collect every Offer in a JSON-LD document, including nested `offers`,
 * arrays, and `@graph` nodes.
 */
export function collectJsonLdOffers(node: unknown): JsonLdOffer[] {
  const offers: JsonLdOffer[] = [];
  const seen = new Set<unknown>();
  const seenOffers = new Set<unknown>();

  function walk(value: unknown): void {
    if (Array.isArray(value)) {
      for (const item of value) {
        walk(item);
      }
      return;
    }
    if (!isRecord(value) || seen.has(value)) {
      return;
    }
    seen.add(value);

    if (typeIncludes(value['@type'], 'Offer')) {
      pushOffer(value, offers, seenOffers);
    }
    if ('offers' in value) {
      pushOffer(value.offers, offers, seenOffers);
    }

    for (const child of Object.values(value)) {
      walk(child);
    }
  }

  walk(node);
  return offers;
}

/**
 * Assert Buy hrefs, availability, and JSON-LD Offer urls for one built piece
 * page. Expected availability comes from the build's merged piece data.
 */
export function assertPiecePageBuyLinks(options: PiecePageBuyLinkCheck): void {
  const { slug, html, listingId, availability } = options;
  const root = parse(html);
  const productPage = root.querySelector('[data-product-page]');
  expect(productPage, `${slug} is missing [data-product-page]`).toBeTruthy();

  const renderedAvailability = productPage?.getAttribute('data-availability');
  expect(
    renderedAvailability,
    `${slug} is missing data-availability`,
  ).toBeTruthy();
  expect(
    renderedAvailability,
    `${slug} data-availability ${renderedAvailability} must equal merged availability ${availability}`,
  ).toBe(availability);

  const purchasable = isPurchasable(availability);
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
      isKaraftCanonicalListingUrl(href),
      `${slug} Buy href ${href} must be the canonical listing URL`,
    ).toBe(true);
    expect(
      shareSaveListingId(href),
      `${slug} Buy href ${href} must contain listing ID ${listingId}`,
    ).toBe(listingId);
  }

  for (const script of root.querySelectorAll(
    'script[type="application/ld+json"]',
  )) {
    const parsed: unknown = JSON.parse(script.innerHTML);
    for (const offer of collectJsonLdOffers(parsed)) {
      const offerUrl = offer.url ?? '';
      expect(
        isKaraftCanonicalListingUrl(offerUrl),
        `${slug} JSON-LD Offer url ${offerUrl} must be the canonical listing URL`,
      ).toBe(true);
      expect(
        shareSaveListingId(offerUrl),
        `${slug} JSON-LD Offer url ${offerUrl} must contain listing ID ${listingId}`,
      ).toBe(listingId);
    }
  }
}

function stripAvailabilityAttribute(html: string): string {
  return html.replace(/\sdata-availability="[^"]*"/g, '');
}

function setAvailabilityAttribute(html: string, value: string): string {
  return html.replace(
    /data-availability="[^"]*"/g,
    `data-availability="${value}"`,
  );
}

function stripBuyLinks(html: string): string {
  return html.replace(/<a\b[^>]*>[\s\S]*?<\/a>/gi, (anchor) =>
    /buy on etsy/i.test(anchor) ? '' : anchor,
  );
}

async function loadPurchasablePiece(): Promise<PublishedPieceBuyLinkSource> {
  const purchasable = (await loadPublishedPieceBuyLinkSources()).find((piece) =>
    isPurchasable(piece.availability),
  );
  expect(purchasable, 'fixture build must publish a purchasable piece').toBeTruthy();
  if (!purchasable) {
    throw new Error('fixture build must publish a purchasable piece');
  }
  return purchasable;
}

function readPieceHtml(slug: string): string {
  return readFileSync(join(piecesDistDir, slug, 'index.html'), 'utf8');
}

describe('JSON-LD Offer collection', () => {
  it('finds Offer urls nested in arrays, offers, and @graph', () => {
    const nested = collectJsonLdOffers({
      '@graph': [
        {
          '@type': 'Product',
          offers: [
            {
              '@type': 'Offer',
              url: 'https://karaftart.etsy.com/listing/9000000001/speckled-latte-mug',
            },
          ],
        },
        {
          '@type': ['Product', 'IndividualProduct'],
          offers: {
            url: 'https://karaftart.etsy.com/listing/9000000002/umber-coffee-mug',
          },
        },
      ],
    });

    expect(nested.map((offer) => offer.url)).toEqual([
      'https://karaftart.etsy.com/listing/9000000001/speckled-latte-mug',
      'https://karaftart.etsy.com/listing/9000000002/umber-coffee-mug',
    ]);
  });
});

describe('built buy links match each piece listing ID', () => {
  it('keeps every rendered Buy href and JSON-LD offer url on the page listing', async () => {
    expect(existsSync(distDir), 'dist/ is missing; run npm run build').toBe(true);
    const publishedPieces = await loadPublishedPieceBuyLinkSources();
    const published = readdirSync(piecesDistDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();

    expect(publishedPieces.length).toBeGreaterThan(0);
    expect(published).toEqual(publishedPieces.map((piece) => piece.slug).sort());

    for (const piece of publishedPieces) {
      const htmlPath = join(piecesDistDir, piece.slug, 'index.html');
      expect(existsSync(htmlPath), `${piece.slug} product page is missing`).toBe(
        true,
      );
      assertPiecePageBuyLinks({
        slug: piece.slug,
        html: readFileSync(htmlPath, 'utf8'),
        listingId: piece.listingId,
        availability: piece.availability,
      });
    }
  });

  it('fails when only data-availability is removed from a purchasable page', async () => {
    expect(existsSync(distDir), 'dist/ is missing; run npm run build').toBe(true);
    const purchasable = await loadPurchasablePiece();
    const mutated = stripAvailabilityAttribute(readPieceHtml(purchasable.slug));

    expect(mutated).not.toMatch(/data-availability=/);
    expect(mutated).toMatch(/Buy on Etsy/i);

    expect(() =>
      assertPiecePageBuyLinks({
        slug: purchasable.slug,
        html: mutated,
        listingId: purchasable.listingId,
        availability: purchasable.availability,
      }),
    ).toThrow(/missing data-availability/);
  });

  it('fails when data-availability is set to a wrong value on a purchasable page', async () => {
    expect(existsSync(distDir), 'dist/ is missing; run npm run build').toBe(true);
    const purchasable = await loadPurchasablePiece();
    const mutated = setAvailabilityAttribute(
      readPieceHtml(purchasable.slug),
      'sold_out',
    );

    expect(mutated).toMatch(/data-availability="sold_out"/);

    expect(() =>
      assertPiecePageBuyLinks({
        slug: purchasable.slug,
        html: mutated,
        listingId: purchasable.listingId,
        availability: purchasable.availability,
      }),
    ).toThrow(/must equal merged availability/);
  });

  it('fails when only the Buy link is removed from a purchasable page', async () => {
    expect(existsSync(distDir), 'dist/ is missing; run npm run build').toBe(true);
    const purchasable = await loadPurchasablePiece();
    const mutated = stripBuyLinks(readPieceHtml(purchasable.slug));

    expect(mutated).toMatch(/data-availability=/);
    expect(mutated).not.toMatch(/Buy on Etsy/i);

    expect(() =>
      assertPiecePageBuyLinks({
        slug: purchasable.slug,
        html: mutated,
        listingId: purchasable.listingId,
        availability: purchasable.availability,
      }),
    ).toThrow(/purchasable and must render a Buy link/);
  });

  it('fails when a purchasable page loses both the Buy link and the availability attribute', async () => {
    expect(existsSync(distDir), 'dist/ is missing; run npm run build').toBe(true);
    const purchasable = await loadPurchasablePiece();
    const mutated = stripBuyLinks(
      stripAvailabilityAttribute(readPieceHtml(purchasable.slug)),
    );

    expect(mutated).not.toMatch(/data-availability=/);
    expect(mutated).not.toMatch(/Buy on Etsy/i);

    expect(() =>
      assertPiecePageBuyLinks({
        slug: purchasable.slug,
        html: mutated,
        listingId: purchasable.listingId,
        availability: purchasable.availability,
      }),
    ).toThrow(/missing data-availability|purchasable and must render a Buy link/);
  });
});
