import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { pieceOverlaySchema, type PieceOverlay } from '../schemas/overlay';
import {
  etsySnapshotSchema,
  type EtsySnapshot,
  type EtsySnapshotListing,
} from '../schemas/snapshot';
import { parseOverlayMarkdown, readOverlayFiles } from './overlay-files';
import { mergePieces, type OverlaySource } from './merge-pieces';
import { readSnapshotFile } from './snapshot';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const fixtureSnapshotPath = path.join(projectRoot, 'data/fixtures/etsy-snapshot.json');
const overlayDir = path.join(projectRoot, 'src/content/pieces');

const EXPECTED_PUBLISHED_SLUGS = [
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

function loadFixtureSnapshot(): EtsySnapshot {
  return readSnapshotFile(fixtureSnapshotPath);
}

async function loadFixtureOverlays(): Promise<OverlaySource[]> {
  return readOverlayFiles(overlayDir, projectRoot);
}

function cloneSnapshot(snapshot: EtsySnapshot): EtsySnapshot {
  return etsySnapshotSchema.parse(JSON.parse(JSON.stringify(snapshot)));
}

function overlayFrom(
  slug: string,
  overlay: PieceOverlay,
): OverlaySource {
  return {
    slug,
    filePath: `src/content/pieces/${slug}.md`,
    overlay,
    body: 'Synthetic overlay body.',
    raw: 'Synthetic overlay body.',
  };
}

function baseOverlay(overrides: Partial<PieceOverlay> = {}): PieceOverlay {
  return pieceOverlaySchema.parse({
    etsyListingId: '9000000001',
    category: 'mugs',
    glaze: 'Oat Speckle',
    specLine: '350 ml · Oat Speckle',
    specifications: {
      capacity: '350 ml',
      clayAndFiring: 'Stoneware',
    },
    care: {
      foodSafe: false,
      leadFree: false,
      microwaveSafe: false,
      dishwasherSafe: false,
    },
    ...overrides,
  });
}

describe('pieces merge publication rules', () => {
  it('does not publish a listing without an overlay', async () => {
    const result = mergePieces({
      snapshot: loadFixtureSnapshot(),
      overlays: await loadFixtureOverlays(),
      projectRoot,
    });

    expect(result.published.map((piece) => piece.etsyListingId)).not.toContain(
      '9000000009',
    );
    expect(result.unpublished).toContainEqual({
      listingId: '9000000009',
      reason: 'no-overlay',
    });
  });

  it('does not publish an overlay with an unverified listing ID', async () => {
    const snapshot = loadFixtureSnapshot();
    const overlays = await loadFixtureOverlays();
    overlays.push(
      overlayFrom(
        'unverified-fixture-piece',
        baseOverlay({ etsyListingId: '9000000099' }),
      ),
    );

    const result = mergePieces({ snapshot, overlays, projectRoot });

    expect(result.published.map((piece) => piece.slug)).not.toContain(
      'unverified-fixture-piece',
    );
    expect(result.unpublished).toContainEqual({
      listingId: '9000000099',
      slug: 'unverified-fixture-piece',
      reason: 'unverified-listing-id',
    });
  });

  it('does not publish a retired overlay listing ID', async () => {
    const result = mergePieces({
      snapshot: loadFixtureSnapshot(),
      overlays: await loadFixtureOverlays(),
      projectRoot,
    });

    expect(result.published.map((piece) => piece.slug)).not.toContain(
      'linen-dinner-plate',
    );
    expect(result.unpublished).toContainEqual({
      listingId: '9000000006',
      slug: 'linen-dinner-plate',
      reason: 'retired',
    });
  });

  it('publishes exactly the expected fixture pieces', async () => {
    const result = mergePieces({
      snapshot: loadFixtureSnapshot(),
      overlays: await loadFixtureOverlays(),
      projectRoot,
    });

    expect(result.published.map((piece) => piece.slug)).toEqual([
      ...EXPECTED_PUBLISHED_SLUGS,
    ]);
  });
});

describe('availability mapping', () => {
  it('maps sold_out to Sold Out', async () => {
    const result = mergePieces({
      snapshot: loadFixtureSnapshot(),
      overlays: await loadFixtureOverlays(),
      projectRoot,
    });
    const soldOut = result.published.find((piece) => piece.slug === 'olive-dip-mug');

    expect(soldOut?.availability).toBe('sold-out');
    expect(soldOut?.availabilityLabel).toBe('Sold Out');
  });

  it('fails validation when an active listing has quantity 0', async () => {
    const snapshot = cloneSnapshot(loadFixtureSnapshot());
    const listing = snapshot.listings.find((entry) => entry.listing_id === '9000000001');
    expect(listing).toBeDefined();
    if (!listing) {
      throw new Error('Fixture listing 9000000001 is missing.');
    }
    listing.quantity = 0;

    const overlays = await loadFixtureOverlays();

    expect(() =>
      mergePieces({
        snapshot,
        overlays,
        projectRoot,
      }),
    ).toThrow(/Listing 9000000001 field quantity: active listings must have a positive quantity/);
  });

  it('publishes an active by-ID listing as available with a Buy link even when shop discovery would omit it (MC-02)', async () => {
    const result = mergePieces({
      snapshot: loadFixtureSnapshot(),
      overlays: await loadFixtureOverlays(),
      projectRoot,
    });
    const mature = result.published.find((piece) => piece.slug === 'synthetic-mature-cup');

    expect(mature?.etsyListingId).toBe('9000000010');
    expect(mature?.availability).toBe('available');
    expect(mature?.availabilityLabel).toBe('Available');
    expect(mature?.quantity).toBeGreaterThan(0);
    expect(mature?.etsyShareSaveUrl).toBe(
      'https://karaftart.etsy.com/listing/9000000010/synthetic-mature-cup',
    );
    expect(mature?.mature).toBe(true);
  });

  it('applies existing publication rules if the MC-02 listing later becomes sold out, private, or retired', async () => {
    const overlays = await loadFixtureOverlays();

    const soldOutSnapshot = cloneSnapshot(loadFixtureSnapshot());
    const soldOutListing = soldOutSnapshot.listings.find(
      (entry) => entry.listing_id === '9000000010',
    );
    expect(soldOutListing).toBeDefined();
    if (!soldOutListing) {
      throw new Error('Fixture listing 9000000010 is missing.');
    }
    soldOutListing.state = 'sold_out';
    soldOutListing.quantity = 0;
    const soldOut = mergePieces({
      snapshot: soldOutSnapshot,
      overlays,
      projectRoot,
    }).published.find((piece) => piece.slug === 'synthetic-mature-cup');
    expect(soldOut?.availabilityLabel).toBe('Sold Out');

    const privateSnapshot = cloneSnapshot(loadFixtureSnapshot());
    const privateListing = privateSnapshot.listings.find(
      (entry) => entry.listing_id === '9000000010',
    );
    expect(privateListing).toBeDefined();
    if (!privateListing) {
      throw new Error('Fixture listing 9000000010 is missing.');
    }
    privateListing.is_private = true;
    const privateResult = mergePieces({
      snapshot: privateSnapshot,
      overlays,
      projectRoot,
    });
    expect(privateResult.published.map((piece) => piece.slug)).not.toContain(
      'synthetic-mature-cup',
    );
    expect(privateResult.unpublished).toContainEqual({
      listingId: '9000000010',
      slug: 'synthetic-mature-cup',
      reason: 'private',
    });

    const retiredSnapshot = cloneSnapshot(loadFixtureSnapshot());
    retiredSnapshot.listings = retiredSnapshot.listings.filter(
      (entry) => entry.listing_id !== '9000000010',
    );
    retiredSnapshot.retired_listing_ids = [
      ...retiredSnapshot.retired_listing_ids,
      '9000000010',
    ];
    const retiredResult = mergePieces({
      snapshot: retiredSnapshot,
      overlays,
      projectRoot,
    });
    expect(retiredResult.published.map((piece) => piece.slug)).not.toContain(
      'synthetic-mature-cup',
    );
    expect(retiredResult.unpublished).toContainEqual({
      listingId: '9000000010',
      slug: 'synthetic-mature-cup',
      reason: 'retired',
    });
  });

  it('does not derive mature from snapshot tags or titles', async () => {
    const snapshot = cloneSnapshot(loadFixtureSnapshot());
    const listing = snapshot.listings.find((entry) => entry.listing_id === '9000000005');
    expect(listing).toBeDefined();
    if (!listing) {
      throw new Error('Fixture listing 9000000005 is missing.');
    }
    listing.tags = [...(listing.tags ?? []), 'mature'];
    listing.title = 'Handmade Ceramic Funny Title';

    const result = mergePieces({
      snapshot,
      overlays: await loadFixtureOverlays(),
      projectRoot,
    });
    const salt = result.published.find((piece) => piece.slug === 'salt-tea-cup');
    expect(salt?.mature).toBe(false);
  });

  it('maps a verified made-to-order overlay', async () => {
    const result = mergePieces({
      snapshot: loadFixtureSnapshot(),
      overlays: await loadFixtureOverlays(),
      projectRoot,
    });
    const madeToOrder = result.published.find(
      (piece) => piece.slug === 'honey-espresso-cup',
    );

    expect(madeToOrder?.availability).toBe('made-to-order');
    expect(madeToOrder?.availabilityLabel).toBe('Made to Order');
  });
});

describe('field precedence, image roles, and Share & Save URLs', () => {
  it('keeps overlay dimensions when set and snapshot title and price', async () => {
    const result = mergePieces({
      snapshot: loadFixtureSnapshot(),
      overlays: await loadFixtureOverlays(),
      projectRoot,
    });
    const latte = result.published.find((piece) => piece.slug === 'speckled-latte-mug');

    expect(latte?.title).toBe('Speckled Latte Mug');
    expect(latte?.price).toEqual({
      amount: 4200,
      divisor: 100,
      currency: 'USD',
      value: 42,
    });
    expect(latte?.specifications.dimensions).toBe('9 × 8 cm / 3.5 × 3.1 in');
    expect(latte?.etsyShareSaveUrl).toBe(
      'https://karaftart.etsy.com/listing/9000000001/speckled-latte-mug',
    );
    expect(latte?.etsyShareSaveVerified).toBe(true);
    expect(latte?.mature).toBe(false);
  });

  it('defaults image roles by rank and honours overrides keyed by Etsy image ID', async () => {
    const snapshot = loadFixtureSnapshot();
    const listing = snapshot.listings.find((entry) => entry.listing_id === '9000000001');
    expect(listing).toBeDefined();
    if (!listing) {
      throw new Error('Fixture listing 9000000001 is missing.');
    }

    const defaultRoles = mergePieces({
      snapshot,
      overlays: [overlayFrom('rank-defaults', baseOverlay())],
      projectRoot,
    }).published[0];

    expect(defaultRoles?.images.map((image) => image.role)).toEqual([
      'front',
      'rim',
      'base',
      'lifestyle',
    ]);

    const overridden = mergePieces({
      snapshot,
      overlays: [
        overlayFrom(
          'role-overrides',
          baseOverlay({
            imageRoles: {
              '9100000004': 'front',
              '9100000001': 'lifestyle',
            },
          }),
        ),
      ],
      projectRoot,
    }).published[0];

    expect(
      overridden?.images.find((image) => image.listingImageId === '9100000004')?.role,
    ).toBe('front');
    expect(
      overridden?.images.find((image) => image.listingImageId === '9100000001')?.role,
    ).toBe('lifestyle');
  });

  it('rewrites an API listing path onto the Share & Save host', () => {
    const snapshot = cloneSnapshot(loadFixtureSnapshot());
    const listing = snapshot.listings.find(
      (entry): entry is EtsySnapshotListing => entry.listing_id === '9000000001',
    );
    expect(listing).toBeDefined();
    if (!listing) {
      throw new Error('Fixture listing 9000000001 is missing.');
    }
    listing.url = 'https://www.etsy.com/listing/9000000001/speckled-latte-mug';

    const result = mergePieces({
      snapshot,
      overlays: [overlayFrom('derived-share-save', baseOverlay())],
      projectRoot,
    });

    expect(result.published[0]?.etsyShareSaveUrl).toBe(
      'https://karaftart.etsy.com/listing/9000000001/speckled-latte-mug',
    );
    expect(result.published[0]?.etsyShareSaveVerified).toBe(false);
  });

  it('rejects an overlay Share & Save URL whose listing ID does not match the piece', () => {
    const overlay = baseOverlay();
    overlay.etsyShareSaveUrl =
      'https://karaftart.etsy.com/listing/9000000002/umber-coffee-mug';

    expect(() =>
      mergePieces({
        snapshot: loadFixtureSnapshot(),
        overlays: [overlayFrom('mismatched-share-save', overlay)],
        projectRoot,
      }),
    ).toThrow(
      /Piece mismatched-share-save \(listing 9000000001\).*listing ID 9000000002 does not match piece listing ID 9000000001/,
    );
  });

  it('rejects an overlay Share & Save URL with no parseable listing ID', () => {
    const overlay = baseOverlay();
    overlay.etsyShareSaveUrl = 'https://karaftart.etsy.com';

    expect(() =>
      mergePieces({
        snapshot: loadFixtureSnapshot(),
        overlays: [overlayFrom('shop-link-share-save', overlay)],
        projectRoot,
      }),
    ).toThrow(/no parseable \/listing\/<id>\/ path/);
  });

  it('rejects overlay Share & Save URLs that use http, another host, query, fragment, userinfo or port', () => {
    const cases = [
      'http://karaftart.etsy.com/listing/9000000001/speckled-latte-mug',
      'https://www.etsy.com/listing/9000000001/speckled-latte-mug',
      'https://karaftart.etsy.com/listing/9000000001/speckled-latte-mug?utm_source=seller',
      'https://karaftart.etsy.com/listing/9000000001/speckled-latte-mug#reviews',
      'https://evil.example@karaftart.etsy.com/listing/9000000001/speckled-latte-mug',
      'https://karaftart.etsy.com:8443/listing/9000000001/speckled-latte-mug',
    ];

    for (const etsyShareSaveUrl of cases) {
      const overlay = baseOverlay();
      overlay.etsyShareSaveUrl = etsyShareSaveUrl;
      expect(() =>
        mergePieces({
          snapshot: loadFixtureSnapshot(),
          overlays: [overlayFrom('invalid-share-save', overlay)],
          projectRoot,
        }),
      ).toThrow(/Piece invalid-share-save/);
    }
  });

  it('rejects a seller override that is not on karaftart.etsy.com', () => {
    const overlay = baseOverlay();
    overlay.etsyShareSaveUrl =
      'https://www.etsy.com/listing/9000000001/speckled-latte-mug';
    expect(() =>
      mergePieces({
        snapshot: loadFixtureSnapshot(),
        overlays: [overlayFrom('bad-share-save', overlay)],
        projectRoot,
      }),
    ).toThrow(/etsyShareSaveUrl/);
  });

  it('rejects a seller override that contains userinfo', () => {
    const overlay = baseOverlay();
    overlay.etsyShareSaveUrl =
      'https://evil.example@karaftart.etsy.com/listing/9000000001/speckled-latte-mug';
    expect(() =>
      mergePieces({
        snapshot: loadFixtureSnapshot(),
        overlays: [overlayFrom('userinfo-share-save', overlay)],
        projectRoot,
      }),
    ).toThrow(/etsyShareSaveUrl/);
  });

  it('rejects a seller override that contains a port', () => {
    const overlay = baseOverlay();
    overlay.etsyShareSaveUrl =
      'https://karaftart.etsy.com:8443/listing/9000000001/speckled-latte-mug';
    expect(() =>
      mergePieces({
        snapshot: loadFixtureSnapshot(),
        overlays: [overlayFrom('port-share-save', overlay)],
        projectRoot,
      }),
    ).toThrow(/etsyShareSaveUrl/);
  });

  it('exposes local image paths relative to the overlay file', async () => {
    const result = mergePieces({
      snapshot: loadFixtureSnapshot(),
      overlays: await loadFixtureOverlays(),
      projectRoot,
    });
    const umber = result.published.find((piece) => piece.slug === 'umber-coffee-mug');
    const cover = umber?.images[0];

    expect(cover?.src).toBe('../../../data/fixtures/media/9100000011.png');
    expect(cover?.width).toBe(1200);
    expect(cover?.height).toBe(900);
    expect((cover?.width ?? 0) / (cover?.height ?? 1)).toBeCloseTo(4 / 3);
  });

  it('exposes an active fixture video and poster for the gallery piece', async () => {
    const result = mergePieces({
      snapshot: loadFixtureSnapshot(),
      overlays: await loadFixtureOverlays(),
      projectRoot,
    });
    const speckled = result.published.find((piece) => piece.slug === 'speckled-latte-mug');
    const sage = result.published.find((piece) => piece.slug === 'sage-side-plate');

    expect(speckled?.video).toEqual({
      videoId: '9200000001',
      width: 640,
      height: 320,
      localPath: 'data/fixtures/media/9200000001.mp4',
      posterSrc: '../../../data/fixtures/media/9200000001-poster.png',
    });
    expect(sage?.video).toBeNull();
  });
});

describe('overlay markdown parser', () => {
  it('reads fixture overlay frontmatter', () => {
    const raw = readFileSync(path.join(overlayDir, 'olive-dip-mug.md'), 'utf8');
    const parsed = parseOverlayMarkdown(raw, 'olive-dip-mug.md');
    expect(pieceOverlaySchema.parse(parsed.data).etsyListingId).toBe('9000000003');
  });
});
