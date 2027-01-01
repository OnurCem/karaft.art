import { createHash } from 'node:crypto';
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
    const sha256 = (value: string): string =>
      createHash('sha256').update(value).digest('hex');
    const recordedShopIdHash =
      'd2093656b14d902bd6af4d9dbfdbf4babad8e2f9d4fa32040bdade46a312e789';
    const recordedListingIdHashes = new Set([
      '25a1e91e6b2d75a3c1321f030f531e260875500b40554cb5bb7dcabfbe5111a3',
      '3dfc563419068f6455deda405cdc6bb616423644f35587b71109108c44b15d4b',
      '735188cb896d52eae1b5a948705c21c36b685a8987b31c5b0b762d2bcacaf18b',
      '750b81d52bc7ee421e3436101b2f14be52c7d02f0712f51ac26d8d5900eed16f',
      'd41e055055f7d6e4e34c56e54f49777843f8087255afac68925233f24f95f9fd',
      '5bfbbd9d663ee736152f04bfa39fb03e5bcd7f90f307255bfd0be035fc897168',
      '2b55b978ea0b58531d1b5d0e5d18d9fde646cdb3bee4d5dab5bceacd6290c765',
      'e8c737be56e748e098ec2e87e79093723db214c73f7314e197a2e5f219ad17a0',
      'c92745461325ac08a8288ac6682240b3e4df32b8b0f4dc57ef262011174eeadd',
      'b76ed45b5e5ea50a9069959704bb80fbd977dbb4cca29356f316c397b4af0346',
      '037cb6d666a0ff5069bfe0db7758678182447a546de9b1067f3805df4fb3ec47',
      'ef7fdde0b59e57d03619368fdc862b5fbdbd616fc43968e71bde7bbc2cfe09b4',
      '8734f07fe03d4a199397b725cf5446adf81a7b9beb5383c6db455395a9610586',
      '87f2939f64ef08bd2e3fbc8cb312b0a6ac976db697cb0fc6354c8ebb72c97ee0',
      'ef10bb4bbab4edea734671fa517775f0087722b9f73a494c061ba0df1ab5e7c8',
      '6454750d8c57f156a55f1ad7bcc26a9effc880b493fceb75ee23bc5cecf7629d',
      '4e606e44fcf5ef7235a7f80d2fb9bf2df97b9c5d923760f13abaa2cc148da6fc',
      'af75037471258340c633932c632f2a5a84eac42404fb225126d8aa5b3093d3cc',
      '2fa32d5574874108c624d435cdddfa5e4b7edbe90f3d1412871b8939d812f64f',
      '5e2d93c2ae786d1f0d8a8e899fe27dbbaa81911fc9adc042988e35f30f97bc8d',
      '5889ce1cca63ff9a1bbf7e4dd08c1081a4ea24dc5ec24dd3a32924c4417dfce1',
      '8f78fe2896b0f40834853a693c3488b33000efcdec4b3476e25f214f96699524',
      'ecd77be144449c4fc3697e541c54a251214124738748d34f59ac1f2525a87f98',
      '460a0bed88567485d349a18cdf63f18039432c7d82da5783a58681cc1caae634',
    ]);
    const recordedTitleHashes = new Set([
      '7061c9b5d39b18ae6d1bbadbb3974add49070114956b67641b9637facc070a9f',
      'd485f292cf9f79cdaffe5cdf6f4b634675a7afa1bc194314113a995a85338de9',
      'c986899f834faf6719ba104229b090ef45011c74bf52346593e394184278b72f',
      'fcbc61bebb441fde4b8305230e6b6500ed79ed8b6b33ef0c4cd52f531bb566ec',
    ]);
    const snapshotText = readFileSync(snapshotPath, 'utf8');
    const overlayText = overlays
      .map((overlay) => readFileSync(join(piecesDir, `${overlay.slug}.md`), 'utf8'))
      .join('\n');
    const combined = `${snapshotText}\n${overlayText}`;

    expect(sha256(String(snapshot.shop_id))).not.toBe(recordedShopIdHash);
    for (const id of collectTenDigitIds(combined)) {
      expect(recordedListingIdHashes.has(sha256(id))).toBe(false);
      expect(sha256(id)).not.toBe(recordedShopIdHash);
    }
    for (const listing of snapshot.listings) {
      expect(recordedTitleHashes.has(sha256(listing.title))).toBe(false);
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
