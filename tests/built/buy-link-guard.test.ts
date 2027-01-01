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

interface JsonLdProduct {
  '@type'?: string;
  offers?: JsonLdOffer | JsonLdOffer[];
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

function offersFromProduct(product: JsonLdProduct): JsonLdOffer[] {
  if (!product.offers) {
    return [];
  }
  return Array.isArray(product.offers) ? product.offers : [product.offers];
}

/**
 * Assert Buy hrefs and JSON-LD Offer urls for one built piece page.
 * Purchasable status is taken from `availability` in the build's piece data.
 */
export function assertPiecePageBuyLinks(options: PiecePageBuyLinkCheck): void {
  const { slug, html, listingId, availability } = options;
  const root = parse(html);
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
    const parsed = JSON.parse(script.innerHTML) as JsonLdProduct;
    if (parsed['@type'] !== 'Product') {
      continue;
    }
    for (const offer of offersFromProduct(parsed)) {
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

function stripBuyLinksAndAvailability(html: string): string {
  return html
    .replace(/\sdata-availability="[^"]*"/g, '')
    .replace(/<a\b[^>]*>[\s\S]*?<\/a>/gi, (anchor) =>
      /buy on etsy/i.test(anchor) ? '' : anchor,
    );
}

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

  it('fails when a purchasable page loses both the Buy link and the availability attribute', async () => {
    expect(existsSync(distDir), 'dist/ is missing; run npm run build').toBe(true);
    const purchasable = (await loadPublishedPieceBuyLinkSources()).find((piece) =>
      isPurchasable(piece.availability),
    );
    expect(purchasable, 'fixture build must publish a purchasable piece').toBeTruthy();
    if (!purchasable) {
      return;
    }

    const htmlPath = join(piecesDistDir, purchasable.slug, 'index.html');
    const html = readFileSync(htmlPath, 'utf8');
    const mutated = stripBuyLinksAndAvailability(html);

    expect(mutated).not.toMatch(/data-availability=/);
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
});
