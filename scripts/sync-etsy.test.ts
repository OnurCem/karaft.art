import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { etsySnapshotSchema } from '../src/lib/schemas';
import {
  isAllowedEtsyUrl,
  runSync,
  validateSyncSnapshot,
} from './sync-etsy.mjs';

const SHOP_ID = '90000001';
const KEYSTRING = 'test-keystring-do-not-log';
const SHARED_SECRET = 'test-shared-secret-do-not-log';
const PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

interface ListingOverrides {
  listing_id?: number | string;
  shop_id?: number | string;
  title?: string;
  description?: string;
  state?: string;
  quantity?: number;
  price?: { amount: number; divisor: number; currency_code: string } | null;
  url?: string;
  is_private?: boolean;
  images?: Array<Record<string, unknown>>;
  videos?: Array<Record<string, unknown>>;
  extra?: Record<string, unknown>;
}

function makeImage(listingId: number, imageId: number, altText: string | null = 'Front view') {
  return {
    listing_id: listingId,
    listing_image_id: imageId,
    rank: 1,
    url_fullxfull: `https://i.etsystatic.com/synthetic/${imageId}.png`,
    full_width: 1200,
    full_height: 800,
    alt_text: altText,
    hex_code: 'C4B094',
  };
}

function makeListing(overrides: ListingOverrides = {}) {
  const listingId = Number(overrides.listing_id ?? 9000000101);
  return {
    listing_id: listingId,
    user_id: 30000001,
    shop_id: Number(overrides.shop_id ?? SHOP_ID),
    title: overrides.title ?? 'Synthetic sync mug',
    description: overrides.description ?? 'Synthetic listing used only in mocked sync tests.',
    state: overrides.state ?? 'active',
    quantity: overrides.quantity ?? 2,
    price:
      overrides.price === undefined
        ? { amount: 4200, divisor: 100, currency_code: 'USD' }
        : overrides.price,
    url: overrides.url ?? `https://www.etsy.com/listing/${listingId}/synthetic-sync-mug`,
    is_private: overrides.is_private ?? false,
    images: overrides.images ?? [makeImage(listingId, listingId + 100000000)],
    videos: overrides.videos ?? [],
    tags: ['mug'],
    taxonomy_id: 1633,
    shop_section_id: 9001,
    has_variations: false,
    item_weight: null,
    item_weight_unit: null,
    item_length: null,
    item_width: null,
    item_height: null,
    item_dimensions_unit: null,
    ...(overrides.extra ?? {}),
  };
}

async function makeRepo(options: { overlayIds?: string[]; previousSnapshot?: unknown } = {}) {
  const repoRoot = await mkdtemp(path.join(tmpdir(), 'karaft-sync-'));
  tempDirs.push(repoRoot);
  const piecesDir = path.join(repoRoot, 'src/content/pieces');
  await mkdir(piecesDir, { recursive: true });

  for (const listingId of options.overlayIds ?? []) {
    await writeFile(
      path.join(piecesDir, `piece-${listingId}.md`),
      `---\netsyListingId: "${listingId}"\ncategory: mugs\n---\n\nSynthetic overlay.\n`,
      'utf8',
    );
  }

  if (options.previousSnapshot) {
    await mkdir(path.join(repoRoot, 'data/etsy'), { recursive: true });
    await writeFile(
      path.join(repoRoot, 'data/etsy/snapshot.json'),
      `${JSON.stringify(options.previousSnapshot, null, 2)}\n`,
      'utf8',
    );
  }

  return repoRoot;
}

function env() {
  return {
    ETSY_API_KEYSTRING: KEYSTRING,
    ETSY_SHARED_SECRET: SHARED_SECRET,
    ETSY_SHOP_ID: SHOP_ID,
  };
}

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

function mediaResponse() {
  return new Response(PNG_BYTES, {
    status: 200,
    headers: { 'content-type': 'image/png' },
  });
}

interface MockCatalog {
  discovered?: ReturnType<typeof makeListing>[];
  batch?: ReturnType<typeof makeListing>[];
  individual?: Record<string, ReturnType<typeof makeListing> | 404>;
  batchStatus?: number;
  discoveryStatus?: number;
  timeout?: boolean;
  retryAfterOnce?: string;
  always429?: boolean;
}

function createFetchMock(catalog: MockCatalog) {
  let sawRetryAfter = false;
  const calls: string[] = [];

  const fetchImpl: typeof fetch = async (input, init) => {
    const headers = new Headers(init?.headers);
    if (String(input).startsWith('https://openapi.etsy.com/')) {
      if (headers.get('x-api-key') !== `${KEYSTRING}:${SHARED_SECRET}`) {
        throw new Error('Mocked Etsy API request was missing the expected x-api-key header.');
      }
    }
    const url = String(input);
    calls.push(url);

    if (catalog.timeout) {
      const error = new Error('aborted');
      error.name = 'AbortError';
      throw error;
    }

    if (url.startsWith('https://i.etsystatic.com/') || url.startsWith('https://v.etsystatic.com/')) {
      return mediaResponse();
    }

    if (catalog.always429) {
      return jsonResponse({ error: 'rate limited' }, 429);
    }

    if (catalog.retryAfterOnce && !sawRetryAfter) {
      sawRetryAfter = true;
      return jsonResponse({ error: 'rate limited' }, 429, { 'retry-after': catalog.retryAfterOnce });
    }

    const parsed = new URL(url);
    if (parsed.pathname.endsWith('/listings/active')) {
      if (catalog.discoveryStatus && catalog.discoveryStatus !== 200) {
        return jsonResponse({ error: 'auth' }, catalog.discoveryStatus);
      }
      const results = catalog.discovered ?? [];
      return jsonResponse({ count: results.length, results });
    }

    if (parsed.pathname.endsWith('/listings/batch')) {
      if (catalog.batchStatus && catalog.batchStatus !== 200) {
        return jsonResponse({ error: 'batch failed' }, catalog.batchStatus);
      }
      const requested = (parsed.searchParams.get('listing_ids') ?? '')
        .split(',')
        .filter(Boolean);
      const source = catalog.batch ?? catalog.discovered ?? [];
      const results = source.filter((listing) => requested.includes(String(listing.listing_id)));
      return jsonResponse({ count: results.length, results });
    }

    const listingMatch = parsed.pathname.match(/\/listings\/(\d+)$/);
    if (listingMatch) {
      const listingId = listingMatch[1] ?? '';
      const individual = catalog.individual?.[listingId];
      if (individual === 404 || individual === undefined) {
        return jsonResponse({ error: 'not found' }, 404);
      }
      return jsonResponse(individual);
    }

    throw new Error(`Unexpected mocked request: ${url}`);
  };

  return { fetchImpl, calls };
}

async function runMockedSync(
  repoRoot: string,
  catalog: MockCatalog,
  extras: { dryRun?: boolean; sleep?: (ms: number) => Promise<void>; log?: (message: string) => void } = {},
) {
  const mock = createFetchMock(catalog);
  const logs: string[] = [];
  const result = await runSync({
    repoRoot,
    env: env(),
    fetchImpl: mock.fetchImpl,
    sleep: extras.sleep ?? (async () => undefined),
    log: extras.log ?? ((message) => logs.push(message)),
    dryRun: extras.dryRun,
    timeoutMs: 50,
    now: () => new Date('2026-12-30T12:00:00.000Z'),
  });
  return { result, logs, calls: mock.calls };
}

describe('Etsy URL allowlist', () => {
  it('accepts https etsy.com and shop subdomains', () => {
    expect(isAllowedEtsyUrl('https://www.etsy.com/listing/9000000101/synthetic')).toBe(true);
    expect(isAllowedEtsyUrl('https://karaftart.etsy.com/listing/9000000101/synthetic')).toBe(true);
    expect(isAllowedEtsyUrl('https://etsy.com/listing/9000000101/synthetic')).toBe(true);
  });

  it('rejects non-https and look-alike hosts', () => {
    expect(isAllowedEtsyUrl('http://www.etsy.com/listing/9000000101/synthetic')).toBe(false);
    expect(isAllowedEtsyUrl('https://etsy.com.evil.example/listing/9000000101')).toBe(false);
    expect(isAllowedEtsyUrl('https://www.etsy.com.attacker.test/listing/9000000101')).toBe(false);
  });
});

describe('sync-etsy mocked scan', () => {
  it('writes a valid snapshot after a complete scan', async () => {
    const listing = makeListing({ listing_id: 9000000101 });
    const repoRoot = await makeRepo({ overlayIds: ['9000000101'] });
    const { result } = await runMockedSync(repoRoot, {
      discovered: [listing],
      batch: [listing],
    });

    expect(result.wrote).toBe(true);
    const snapshotPath = path.join(repoRoot, 'data/etsy/snapshot.json');
    const snapshot = JSON.parse(await readFile(snapshotPath, 'utf8')) as unknown;
    expect(etsySnapshotSchema.safeParse(snapshot).success).toBe(true);
    expect(validateSyncSnapshot(snapshot).listings).toHaveLength(1);

    const imagePath = path.join(repoRoot, 'data/media/9100000101.png');
    expect(existsSync(imagePath)).toBe(true);
    expect(Buffer.compare(await readFile(imagePath), PNG_BYTES)).toBe(0);
    const written = validateSyncSnapshot(snapshot).listings[0];
    expect(written?.images[0]?.full_width).toBe(1200);
    expect(written?.images[0]?.full_height).toBe(800);
    expect(written?.images[0]?.local_path).toBe('data/media/9100000101.png');
  });

  it('fetches overlay IDs that discovery does not return', async () => {
    const discovered = makeListing({ listing_id: 9000000101, title: 'Discovered mug' });
    const overlayOnly = makeListing({
      listing_id: 9000000102,
      title: 'Overlay-only mug omitted by discovery',
    });
    const repoRoot = await makeRepo({ overlayIds: ['9000000101', '9000000102'] });
    const { result, calls } = await runMockedSync(repoRoot, {
      discovered: [discovered],
      batch: [discovered, overlayOnly],
    });

    const batchCall = calls.find((url) => url.includes('/listings/batch'));
    expect(batchCall).toBeDefined();
    expect(batchCall).toContain('9000000101');
    expect(batchCall).toContain('9000000102');
    expect(result.snapshot.listings.map((listing) => listing.listing_id)).toEqual([
      '9000000101',
      '9000000102',
    ]);
  });

  it('keeps an overlay listing active when discovery omits it and by-ID lookup returns active quantity 2', async () => {
    const discovered = makeListing({ listing_id: 9000000101, title: 'Discovered mug' });
    const omittedActive = makeListing({
      listing_id: 9000000102,
      title: 'Overlay listing omitted from shop discovery',
      state: 'active',
      quantity: 2,
    });
    const repoRoot = await makeRepo({ overlayIds: ['9000000101', '9000000102'] });
    const { result, calls } = await runMockedSync(repoRoot, {
      discovered: [discovered],
      batch: [discovered, omittedActive],
    });

    const discoveryCall = calls.find((url) => url.includes('/listings/active'));
    const batchCall = calls.find((url) => url.includes('/listings/batch'));
    expect(discoveryCall).toBeDefined();
    expect(batchCall).toContain('9000000102');

    const omitted = result.snapshot.listings.find((listing) => listing.listing_id === '9000000102');
    expect(omitted).toBeDefined();
    expect(omitted?.state).toBe('active');
    expect(omitted?.quantity).toBe(2);
    expect(result.snapshot.retired_listing_ids).not.toContain('9000000102');
    expect(result.snapshot.listings.map((listing) => listing.listing_id)).toContain('9000000102');
  });

  it('exits without writing when a batch lookup fails', async () => {
    const listing = makeListing();
    const repoRoot = await makeRepo({ overlayIds: ['9000000101'] });
    await expect(
      runMockedSync(repoRoot, {
        discovered: [listing],
        batchStatus: 500,
      }),
    ).rejects.toThrow(/batch listing lookup failed/i);
    expect(existsSync(path.join(repoRoot, 'data/etsy/snapshot.json'))).toBe(false);
  });

  it('exits without writing on timeout', async () => {
    const repoRoot = await makeRepo();
    await expect(runMockedSync(repoRoot, { timeout: true })).rejects.toThrow(/timed out/i);
    expect(existsSync(path.join(repoRoot, 'data/etsy/snapshot.json'))).toBe(false);
  });

  it('exits without writing on an auth error', async () => {
    const repoRoot = await makeRepo();
    await expect(
      runMockedSync(repoRoot, { discoveryStatus: 401 }),
    ).rejects.toThrow(/authentication failed/i);
    expect(existsSync(path.join(repoRoot, 'data/etsy/snapshot.json'))).toBe(false);
  });

  it('marks a previously published ID retired after a confirmed 404', async () => {
    const live = makeListing({ listing_id: 9000000101 });
    const repoRoot = await makeRepo({
      overlayIds: ['9000000101', '9000000103'],
      previousSnapshot: {
        shop_id: SHOP_ID,
        generated_at: '2026-12-29T00:00:00.000Z',
        listings: [
          {
            listing_id: '9000000103',
            shop_id: SHOP_ID,
            title: 'Previously published cup',
            description: 'Synthetic',
            state: 'sold_out',
            quantity: 0,
            url: 'https://www.etsy.com/listing/9000000103/previous',
            images: [],
          },
        ],
        retired_listing_ids: [],
      },
    });

    const { result } = await runMockedSync(repoRoot, {
      discovered: [live],
      batch: [live],
      individual: { '9000000103': 404 },
    });

    expect(result.snapshot.retired_listing_ids).toContain('9000000103');
    expect(result.snapshot.listings.map((listing) => listing.listing_id)).toEqual(['9000000101']);
  });

  it('writes nothing during --dry-run', async () => {
    const listing = makeListing();
    const repoRoot = await makeRepo({ overlayIds: ['9000000101'] });
    const { result } = await runMockedSync(
      repoRoot,
      { discovered: [listing], batch: [listing] },
      { dryRun: true },
    );

    expect(result.wrote).toBe(false);
    expect(existsSync(path.join(repoRoot, 'data/etsy/snapshot.json'))).toBe(false);
    expect(existsSync(path.join(repoRoot, 'data/media'))).toBe(false);
  });

  it('reports new listings without overlays and listings missing alt text', async () => {
    const withOverlay = makeListing({
      listing_id: 9000000101,
      images: [makeImage(9000000101, 9100000101, null)],
    });
    const withoutOverlay = makeListing({
      listing_id: 9000000109,
      title: 'Synthetic unlisted cup',
      images: [makeImage(9000000109, 9100000109, 'Has alt text')],
    });
    const repoRoot = await makeRepo({ overlayIds: ['9000000101'] });
    const logs: string[] = [];
    const { result } = await runMockedSync(
      repoRoot,
      { discovered: [withOverlay, withoutOverlay], batch: [withOverlay, withoutOverlay] },
      { log: (message) => logs.push(message) },
    );

    expect(result.report.newListingsWithoutOverlays).toEqual(['9000000109']);
    expect(result.report.listingsMissingAltText).toEqual(['9000000101']);
    expect(logs.join('\n')).toContain('New listings without overlays:');
    expect(logs.join('\n')).toContain('9000000109');
    expect(logs.join('\n')).toContain('Listings missing alt text:');
    expect(logs.join('\n')).toContain('9000000101');
  });

  it('waits for Retry-After on HTTP 429', async () => {
    const listing = makeListing();
    const repoRoot = await makeRepo({ overlayIds: ['9000000101'] });
    const sleep = vi.fn(async () => undefined);
    await runMockedSync(
      repoRoot,
      { discovered: [listing], batch: [listing], retryAfterOnce: '2' },
      { sleep },
    );
    expect(sleep).toHaveBeenCalledWith(2000);
  });

  it('stops after the 429 retry cap without writing', async () => {
    const repoRoot = await makeRepo();
    const sleep = vi.fn(async () => undefined);
    await expect(
      runMockedSync(repoRoot, { always429: true }, { sleep }),
    ).rejects.toThrow(/Rate limited after 3 retries/);
    expect(sleep).toHaveBeenCalledTimes(3);
    expect(existsSync(path.join(repoRoot, 'data/etsy/snapshot.json'))).toBe(false);
  });

  it('does not log API credentials', async () => {
    const listing = makeListing();
    const repoRoot = await makeRepo({ overlayIds: ['9000000101'] });
    const logs: string[] = [];
    await runMockedSync(
      repoRoot,
      { discovered: [listing], batch: [listing] },
      { log: (message) => logs.push(message) },
    );
    const output = logs.join('\n');
    expect(output).not.toContain(KEYSTRING);
    expect(output).not.toContain(SHARED_SECRET);
  });
});

describe('T-003 hardening during sync validation', () => {
  async function expectValidationFailure(listing: ReturnType<typeof makeListing>) {
    const repoRoot = await makeRepo({ overlayIds: [String(listing.listing_id)] });
    await expect(
      runMockedSync(repoRoot, { discovered: [listing], batch: [listing] }),
    ).rejects.toThrow(/failed validation|private/i);
    expect(existsSync(path.join(repoRoot, 'data/etsy/snapshot.json'))).toBe(false);
  }

  it('rejects a non-https Etsy URL', async () => {
    await expectValidationFailure(
      makeListing({ url: 'http://www.etsy.com/listing/9000000101/synthetic-sync-mug' }),
    );
  });

  it('rejects a look-alike Etsy URL', async () => {
    await expectValidationFailure(
      makeListing({ url: 'https://etsy.com.evil.example/listing/9000000101/synthetic-sync-mug' }),
    );
  });

  it('rejects a price of 0', async () => {
    await expectValidationFailure(
      makeListing({ price: { amount: 0, divisor: 100, currency_code: 'USD' } }),
    );
  });

  it('rejects a bad currency code', async () => {
    await expectValidationFailure(
      makeListing({ price: { amount: 4200, divisor: 100, currency_code: 'usd' } }),
    );
  });

  it('rejects quantity 0 on an active listing', async () => {
    await expectValidationFailure(makeListing({ state: 'active', quantity: 0 }));
  });

  it('rejects a duplicate listing ID', async () => {
    const listing = makeListing();
    const repoRoot = await makeRepo({ overlayIds: ['9000000101'] });
    const fetchImpl: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes('/listings/active')) {
        return jsonResponse({ count: 1, results: [listing] });
      }
      if (url.includes('/listings/batch')) {
        return jsonResponse({ count: 2, results: [listing, listing] });
      }
      if (url.startsWith('https://i.etsystatic.com/')) {
        return mediaResponse();
      }
      throw new Error(`Unexpected mocked request: ${url}`);
    };

    await expect(
      runSync({
        repoRoot,
        env: env(),
        fetchImpl,
        sleep: async () => undefined,
        log: () => undefined,
      }),
    ).rejects.toThrow(/Duplicate listing ID/);
    expect(existsSync(path.join(repoRoot, 'data/etsy/snapshot.json'))).toBe(false);
  });

  it('rejects a private listing', async () => {
    await expectValidationFailure(makeListing({ is_private: true }));
  });

  it('rejects an unknown snapshot key', () => {
    expect(() =>
      validateSyncSnapshot({
        shop_id: SHOP_ID,
        generated_at: '2026-12-30T12:00:00.000Z',
        listings: [],
        retired_listing_ids: [],
        unexpected: true,
      }),
    ).toThrow(/unknown|unrecognized|Snapshot validation failed/i);
  });
});
