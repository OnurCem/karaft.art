import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse as parseYaml } from 'yaml';
import { describe, expect, it } from 'vitest';
import { etsySnapshotSchema, pieceOverlaySchema } from '../schemas';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const snapshotPath = join(repoRoot, 'data/fixtures/etsy-snapshot.json');
const piecesDir = join(repoRoot, 'src/content/pieces');
const FRONTMATTER_PATTERN = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/;

/** Reserved synthetic listing IDs. Real Karaft Art listing IDs must never appear. */
const SYNTHETIC_LISTING_ID_MIN = 9000000001;
const SYNTHETIC_LISTING_ID_MAX = 9000000999;
const SYNTHETIC_IMAGE_ID_MIN = 9100000001;
const SYNTHETIC_IMAGE_ID_MAX = 9100000999;
const SYNTHETIC_VIDEO_ID_MIN = 9200000001;
const SYNTHETIC_VIDEO_ID_MAX = 9200000999;
const REAL_KARAFT_LISTING_ID = '4480301420';

interface OverlayFile {
  slug: string;
  data: unknown;
}

function loadSnapshot(): unknown {
  return JSON.parse(readFileSync(snapshotPath, 'utf8')) as unknown;
}

function loadOverlays(): OverlayFile[] {
  return readdirSync(piecesDir)
    .filter((name) => name.endsWith('.md'))
    .sort()
    .map((filename) => {
      const raw = readFileSync(join(piecesDir, filename), 'utf8');
      const match = FRONTMATTER_PATTERN.exec(raw);
      if (!match) {
        throw new Error(`Overlay ${filename} is missing YAML frontmatter.`);
      }
      return {
        slug: filename.replace(/\.md$/, ''),
        data: parseYaml(match[1] ?? ''),
      };
    });
}

function listingIdNumber(value: string | number): number {
  return Number(value);
}

function isInRange(value: string | number, min: number, max: number): boolean {
  const id = listingIdNumber(value);
  return Number.isInteger(id) && id >= min && id <= max;
}

function isSyntheticListingId(value: string | number): boolean {
  return isInRange(value, SYNTHETIC_LISTING_ID_MIN, SYNTHETIC_LISTING_ID_MAX);
}

function collectTenDigitIds(text: string): string[] {
  return [...text.matchAll(/\b(\d{10})\b/g)].map((match) => match[1] ?? '');
}

describe('fixture snapshot and PDF piece overlays', () => {
  const snapshot = etsySnapshotSchema.parse(loadSnapshot());
  const overlays = loadOverlays().map((overlay) => ({
    slug: overlay.slug,
    data: pieceOverlaySchema.parse(overlay.data),
  }));
  const overlayIds = new Set(overlays.map((overlay) => overlay.data.etsyListingId));
  const listingById = new Map(
    snapshot.listings.map((listing) => [listing.listing_id, listing]),
  );

  it('validates the fixture against the snapshot schema', () => {
    expect(snapshot.shop_id).toBe('90000001');
    expect(snapshot.listings.length).toBeGreaterThan(0);
  });

  it('includes eight PDF piece overlays and the synthetic fixture overlays', () => {
    expect(overlays.map((overlay) => overlay.slug)).toEqual([
      'clay-tumbler',
      'honey-espresso-cup',
      'linen-dinner-plate',
      'oat-stoneware-saucer',
      'olive-dip-mug',
      'pairs-demo-cup',
      'sage-side-plate',
      'salt-tea-cup',
      'sold-out-sort-cup',
      'speckled-latte-mug',
      'synthetic-mature-cup',
      'umber-coffee-mug',
    ]);
  });

  it('covers a mature overlay set by hand', () => {
    const overlay = overlays.find((entry) => entry.slug === 'synthetic-mature-cup');
    expect(overlay?.data.mature).toBe(true);
    expect(overlay?.data.featured).toBe(true);
    expect(overlay?.data.sortOrder).toBe(0);
    const listing = listingById.get(overlay?.data.etsyListingId ?? '');
    expect(listing?.state).toBe('active');
    expect(listing?.quantity).toBeGreaterThan(0);
    expect(
      overlays
        .filter((entry) => entry.slug !== 'synthetic-mature-cup')
        .every((entry) => entry.data.mature === false),
    ).toBe(true);
  });

  it('covers an available listing', () => {
    const listing = listingById.get('9000000001');
    expect(listing?.state).toBe('active');
    expect(listing?.quantity).toBeGreaterThan(0);
    expect(overlayIds.has('9000000001')).toBe(true);
  });

  it('covers a sold-out listing with a public price', () => {
    const listing = listingById.get('9000000003');
    expect(listing?.state).toBe('sold_out');
    expect(listing?.quantity).toBe(0);
    expect(listing?.price).toEqual({
      amount: 4400,
      divisor: 100,
      currency_code: 'USD',
    });
  });

  it('covers a sold-out listing without a price', () => {
    const listing = listingById.get('9000000008');
    expect(listing?.state).toBe('sold_out');
    expect(listing?.quantity).toBe(0);
    expect(listing?.price ?? null).toBeNull();
    const overlay = overlays.find((entry) => entry.slug === 'oat-stoneware-saucer');
    expect(overlay?.data.category).toBe('plates');
  });

  it('covers a made-to-order overlay', () => {
    const overlay = overlays.find((entry) => entry.slug === 'honey-espresso-cup');
    expect(overlay?.data.fulfillment).toBe('made-to-order');
    const listing = listingById.get(overlay?.data.etsyListingId ?? '');
    expect(listing?.state).toBe('active');
    expect(listing?.quantity).toBeGreaterThan(0);
  });

  it('covers a retired listing ID', () => {
    expect(snapshot.retired_listing_ids).toContain('9000000006');
    expect(listingById.has('9000000006')).toBe(false);
    expect(overlayIds.has('9000000006')).toBe(true);
  });

  it('covers a non-standard ratio photo', () => {
    const listing = listingById.get('9000000002');
    const image = listing?.images[0];
    expect(image?.full_width).toBe(1200);
    expect(image?.full_height).toBe(900);
    expect((image?.full_width ?? 0) / (image?.full_height ?? 1)).toBeCloseTo(4 / 3);

    const standardImages = snapshot.listings
      .filter((entry) => entry.listing_id !== '9000000002')
      .flatMap((entry) => entry.images);
    expect(standardImages.length).toBeGreaterThan(0);
    expect(
      standardImages.every(
        (entry) =>
          entry.full_width != null &&
          entry.full_height != null &&
          entry.full_width / entry.full_height === 3 / 2,
      ),
    ).toBe(true);
  });

  it('covers a fixture piece with an active video', () => {
    const listing = listingById.get('9000000001');
    const video = listing?.videos?.[0];
    expect(video?.video_state).toBe('active');
    expect(video?.video_id).toBe('9200000001');
    expect(video?.width).toBe(640);
    expect(video?.height).toBe(320);
    expect(video?.local_path).toBe('data/fixtures/media/9200000001.mp4');
    expect(video?.local_poster_path).toBe(
      'data/fixtures/media/9200000001-poster.png',
    );

    const otherVideos = snapshot.listings
      .filter((entry) => entry.listing_id !== '9000000001')
      .flatMap((entry) => entry.videos ?? []);
    expect(otherVideos).toEqual([]);
  });

  it('covers a listing without alt text', () => {
    const listing = listingById.get('9000000001');
    expect(listing?.images.length).toBeGreaterThan(0);
    expect(
      listing?.images.every((image) => image.alt_text == null || image.alt_text === ''),
    ).toBe(true);
  });

  it('covers a listing with no overlay', () => {
    const listing = listingById.get('9000000009');
    expect(listing).toBeDefined();
    expect(overlayIds.has('9000000009')).toBe(false);
  });

  it('keeps every fixture listing ID inside the synthetic range', () => {
    const ids = [
      ...snapshot.listings.map((listing) => listing.listing_id),
      ...snapshot.retired_listing_ids,
      ...overlays.map((overlay) => overlay.data.etsyListingId),
    ];

    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) {
      expect(isSyntheticListingId(id), `listing ID ${id} is outside the synthetic range`).toBe(
        true,
      );
    }
  });

  it('keeps listing URLs on synthetic IDs and off real Karaft Art listing IDs', () => {
    const overlayText = overlays
      .map((overlay) => readFileSync(join(piecesDir, `${overlay.slug}.md`), 'utf8'))
      .join('\n');
    const snapshotText = readFileSync(snapshotPath, 'utf8');
    const combined = `${snapshotText}\n${overlayText}`;

    expect(combined).not.toContain(REAL_KARAFT_LISTING_ID);

    const urls = [
      ...snapshot.listings.map((listing) => listing.url),
      ...overlays
        .map((overlay) => overlay.data.etsyShareSaveUrl)
        .filter((url): url is string => typeof url === 'string'),
    ];

    for (const url of urls) {
      expect(url).toMatch(
        /^https:\/\/karaftart\.etsy\.com\/listing\/(9000000\d{3})\/[a-z0-9-]+$/,
      );
      const listingId = url.split('/')[4];
      expect(isSyntheticListingId(listingId ?? '')).toBe(true);
      expect(url).not.toContain(REAL_KARAFT_LISTING_ID);
    }

    for (const id of collectTenDigitIds(combined)) {
      const syntheticListing = isSyntheticListingId(id);
      const syntheticImage = isInRange(id, SYNTHETIC_IMAGE_ID_MIN, SYNTHETIC_IMAGE_ID_MAX);
      const syntheticVideo = isInRange(id, SYNTHETIC_VIDEO_ID_MIN, SYNTHETIC_VIDEO_ID_MAX);
      expect(
        syntheticListing || syntheticImage || syntheticVideo,
        `ID ${id} is outside the synthetic listing, image, and video ranges`,
      ).toBe(true);
    }
  });

  it('does not copy recorded KaraftArt shop IDs, listing titles, or live listing IDs', () => {
    const recordedShopId = '38820490';
    const recordedListingIds = [
      '4492946653',
      '4492948744',
      '4492349261',
      '1416033774',
      '4489761388',
      '1450153277',
      '4480301420',
      '4626290514',
      '4625598632',
      '1437963311',
      '4624713254',
      '1419936802',
      '1434108477',
      '1419895766',
      '1417631058',
      '1408424270',
      '1404804876',
      '1408883781',
      '4497867561',
      '4497432065',
      '1450774086',
      '1464946081',
      '1450757458',
      '4492338917',
    ];
    const recordedTitles = [
      'Handmade Ceramic Cactus Ring Holder: Jewelry Organizer Dish',
      'Handmade Stoneware Mug, Natural Drip Glaze',
      'Handmade Stoneware Boob Mug, Feminist Art Cup',
      'Handmade Stoneware Tumbler, Rustic Two-Tone Pottery',
    ];
    const snapshotText = readFileSync(snapshotPath, 'utf8');
    const overlayText = overlays
      .map((overlay) => readFileSync(join(piecesDir, `${overlay.slug}.md`), 'utf8'))
      .join('\n');
    const combined = `${snapshotText}\n${overlayText}`;

    expect(String(snapshot.shop_id)).not.toBe(recordedShopId);
    expect(combined).not.toContain(recordedShopId);
    for (const listingId of recordedListingIds) {
      expect(combined).not.toContain(listingId);
    }
    for (const title of recordedTitles) {
      expect(combined).not.toContain(title);
    }
    for (const listing of snapshot.listings) {
      expect(listing.description.toLowerCase()).toContain('synthetic');
      expect(listing.description.toLowerCase()).toContain('not a live etsy listing');
    }
  });

  it('points local placeholder images at committed fixture files', () => {
    for (const listing of snapshot.listings) {
      expect(listing.images.length).toBeGreaterThan(0);
      for (const image of listing.images) {
        expect(image.local_path).toMatch(/^data\/fixtures\/media\/\d+\.png$/);
        const bytes = readFileSync(join(repoRoot, image.local_path ?? ''));
        expect(bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))).toBe(
          true,
        );
      }

      for (const video of listing.videos ?? []) {
        expect(video.local_path).toMatch(/^data\/fixtures\/media\/\d+\.mp4$/);
        const videoBytes = readFileSync(join(repoRoot, video.local_path ?? ''));
        expect(videoBytes.subarray(4, 8).toString('ascii')).toBe('ftyp');
        if (video.local_poster_path) {
          const posterBytes = readFileSync(join(repoRoot, video.local_poster_path));
          expect(
            posterBytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
          ).toBe(true);
        }
      }
    }
  });
});
