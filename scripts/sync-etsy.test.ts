import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { etsySnapshotSchema } from '../src/lib/schemas';
import {
  isAllowedEtsyUrl,
  isAllowedMediaUrl,
  isKaraftShareSaveUrl,
  DEFAULT_REQUEST_BUDGET,
  MIN_RETRY_BACKOFF_MS,
  recoverCatalog,
  resolveRequestBudget,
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
  extras: {
    dryRun?: boolean;
    bootstrap?: boolean;
    sleep?: (ms: number) => Promise<void>;
    log?: (message: string) => void;
  } = {},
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
    bootstrap: extras.bootstrap ?? true,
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
        bootstrap: true,
      }),
    ).rejects.toThrow(/Duplicate listing ID/);
    expect(existsSync(path.join(repoRoot, 'data/etsy/snapshot.json'))).toBe(false);
  });

  it('hides a private listing without failing the scan', async () => {
    const live = makeListing({ listing_id: 9000000101 });
    const turnedPrivate = makeListing({ listing_id: 9000000102, is_private: true });
    const repoRoot = await makeRepo({
      overlayIds: ['9000000101', '9000000102'],
      previousSnapshot: {
        shop_id: SHOP_ID,
        generated_at: '2026-12-29T00:00:00.000Z',
        listings: [
          {
            listing_id: '9000000102',
            shop_id: SHOP_ID,
            title: 'Previously public cup',
            description: 'Synthetic',
            state: 'active',
            quantity: 1,
            url: 'https://www.etsy.com/listing/9000000102/previous',
            images: [],
          },
        ],
        retired_listing_ids: [],
      },
    });

    const { result } = await runMockedSync(repoRoot, {
      discovered: [live],
      batch: [live, turnedPrivate],
    });

    expect(result.wrote).toBe(true);
    expect(result.snapshot.listings.map((listing) => listing.listing_id)).toEqual(['9000000101']);
    expect(result.snapshot.retired_listing_ids).toContain('9000000102');
    expect(result.report.hiddenPrivateListingIds).toEqual(['9000000102']);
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

const PREVIOUS_MEDIA_NAME = '9100000199.png';
const PREVIOUS_MEDIA_BYTES = Buffer.from('previous-media-bytes');

function previousSnapshotFixture() {
  return {
    shop_id: SHOP_ID,
    generated_at: '2026-12-29T00:00:00.000Z',
    listings: [
      {
        listing_id: '9000000101',
        shop_id: SHOP_ID,
        title: 'Previously published mug',
        description: 'Synthetic',
        state: 'active',
        quantity: 2,
        price: { amount: 4200, divisor: 100, currency_code: 'USD' },
        url: 'https://www.etsy.com/listing/9000000101/previous',
        images: [
          {
            listing_image_id: '9100000199',
            rank: 1,
            url_fullxfull: 'https://i.etsystatic.com/synthetic/9100000199.png',
            local_path: `data/media/${PREVIOUS_MEDIA_NAME}`,
          },
        ],
      },
    ],
    retired_listing_ids: [] as string[],
  };
}

async function seedLiveCatalog(repoRoot: string, snapshot: unknown = previousSnapshotFixture()) {
  await mkdir(path.join(repoRoot, 'data/etsy'), { recursive: true });
  await mkdir(path.join(repoRoot, 'data/media'), { recursive: true });
  const snapshotPath = path.join(repoRoot, 'data/etsy/snapshot.json');
  const mediaPath = path.join(repoRoot, 'data/media', PREVIOUS_MEDIA_NAME);
  const snapshotText = `${JSON.stringify(snapshot, null, 2)}\n`;
  await writeFile(snapshotPath, snapshotText, 'utf8');
  await writeFile(mediaPath, PREVIOUS_MEDIA_BYTES);
  return { snapshotPath, mediaPath, snapshotText };
}

async function expectLiveCatalogUnchanged(
  snapshotPath: string,
  mediaPath: string,
  snapshotText: string,
) {
  expect(await readFile(snapshotPath, 'utf8')).toBe(snapshotText);
  expect(Buffer.compare(await readFile(mediaPath), PREVIOUS_MEDIA_BYTES)).toBe(0);
}

function apiHeadersOk(init?: RequestInit) {
  const headers = new Headers(init?.headers);
  return headers.get('x-api-key') === `${KEYSTRING}:${SHARED_SECRET}`;
}

describe('T-007b sync hardening', () => {
  it('item 1: 5xx, 429, 401, 403, timeout and malformed JSON leave the live catalog unchanged', async () => {
    const listing = makeListing({ listing_id: 9000000101 });
    const cases: Array<{
      name: string;
      fetchImpl: typeof fetch;
    }> = [
      {
        name: '5xx',
        fetchImpl: async (input, init) => {
          if (String(input).startsWith('https://openapi.etsy.com/') && !apiHeadersOk(init)) {
            throw new Error('missing x-api-key');
          }
          if (String(input).includes('/listings/batch')) {
            return jsonResponse({ error: 'unavailable' }, 503);
          }
          if (String(input).includes('/listings/active')) {
            return jsonResponse({ count: 1, results: [listing] });
          }
          throw new Error(`Unexpected ${String(input)}`);
        },
      },
      {
        name: '429',
        fetchImpl: async (input, init) => {
          if (String(input).startsWith('https://openapi.etsy.com/') && !apiHeadersOk(init)) {
            throw new Error('missing x-api-key');
          }
          return jsonResponse({ error: 'rate limited' }, 429, { 'retry-after': '1' });
        },
      },
      {
        name: '401',
        fetchImpl: async (input, init) => {
          if (String(input).startsWith('https://openapi.etsy.com/') && !apiHeadersOk(init)) {
            throw new Error('missing x-api-key');
          }
          return jsonResponse({ error: 'auth' }, 401);
        },
      },
      {
        name: '403',
        fetchImpl: async (input, init) => {
          if (String(input).startsWith('https://openapi.etsy.com/') && !apiHeadersOk(init)) {
            throw new Error('missing x-api-key');
          }
          return jsonResponse({ error: 'forbidden' }, 403);
        },
      },
      {
        name: 'timeout',
        fetchImpl: async () => {
          const error = new Error('aborted');
          error.name = 'AbortError';
          throw error;
        },
      },
      {
        name: 'malformed JSON',
        fetchImpl: async (input, init) => {
          if (String(input).startsWith('https://openapi.etsy.com/') && !apiHeadersOk(init)) {
            throw new Error('missing x-api-key');
          }
          return new Response('{not-json', {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        },
      },
    ];

    for (const testCase of cases) {
      const repoRoot = await makeRepo({ overlayIds: ['9000000101'] });
      const live = await seedLiveCatalog(repoRoot);
      await expect(
        runSync({
          repoRoot,
          env: env(),
          fetchImpl: testCase.fetchImpl,
          sleep: async () => undefined,
          log: () => undefined,
          timeoutMs: 50,
        }),
      ).rejects.toThrow();
      await expectLiveCatalogUnchanged(live.snapshotPath, live.mediaPath, live.snapshotText);
      const kept = JSON.parse(live.snapshotText) as { listings: Array<{ listing_id: string; state: string }> };
      expect(kept.listings[0]?.listing_id).toBe('9000000101');
      expect(kept.listings[0]?.state).toBe('active');
    }
  });

  it('item 1: a 5xx from the by-ID lookup does not retire a listing missing from the batch', async () => {
    const liveListing = makeListing({ listing_id: 9000000101 });
    const repoRoot = await makeRepo({ overlayIds: ['9000000101', '9000000103'] });
    const previous = previousSnapshotFixture();
    previous.listings.push({
      listing_id: '9000000103',
      shop_id: SHOP_ID,
      title: 'Archive cup',
      description: 'Synthetic',
      state: 'sold_out',
      quantity: 0,
      price: { amount: 4200, divisor: 100, currency_code: 'USD' },
      url: 'https://www.etsy.com/listing/9000000103/archive',
      images: [],
    });
    const live = await seedLiveCatalog(repoRoot, previous);

    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.startsWith('https://openapi.etsy.com/') && !apiHeadersOk(init)) {
        throw new Error('missing x-api-key');
      }
      if (url.includes('/listings/active')) {
        return jsonResponse({ count: 1, results: [liveListing] });
      }
      if (url.includes('/listings/batch')) {
        return jsonResponse({ count: 1, results: [liveListing] });
      }
      if (url.includes('/listings/9000000103')) {
        return jsonResponse({ error: 'unavailable' }, 500);
      }
      throw new Error(`Unexpected ${url}`);
    };

    await expect(
      runSync({
        repoRoot,
        env: env(),
        fetchImpl,
        sleep: async () => undefined,
        log: () => undefined,
      }),
    ).rejects.toThrow(/HTTP 500/);
    await expectLiveCatalogUnchanged(live.snapshotPath, live.mediaPath, live.snapshotText);
  });

  it('item 1: only a confirmed 404 from the by-ID lookup retires a listing', async () => {
    const liveListing = makeListing({ listing_id: 9000000101 });
    const repoRoot = await makeRepo({ overlayIds: ['9000000101', '9000000103'] });
    const previous = previousSnapshotFixture();
    previous.listings.push({
      listing_id: '9000000103',
      shop_id: SHOP_ID,
      title: 'Archive cup',
      description: 'Synthetic',
      state: 'sold_out',
      quantity: 0,
      price: { amount: 4200, divisor: 100, currency_code: 'USD' },
      url: 'https://www.etsy.com/listing/9000000103/archive',
      images: [],
    });
    await seedLiveCatalog(repoRoot, previous);

    const { result } = await runMockedSync(repoRoot, {
      discovered: [liveListing],
      batch: [liveListing],
      individual: { '9000000103': 404 },
    });

    expect(result.snapshot.retired_listing_ids).toContain('9000000103');
    expect(result.snapshot.listings.map((listing) => listing.listing_id)).toEqual(['9000000101']);
  });

  it('item 2: does not treat an empty page as the end while count says more remain', async () => {
    const first = makeListing({ listing_id: 9000000101, title: 'Page one mug' });
    const repoRoot = await makeRepo({ overlayIds: ['9000000101'] });
    const live = await seedLiveCatalog(repoRoot);

    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.startsWith('https://openapi.etsy.com/') && !apiHeadersOk(init)) {
        throw new Error('missing x-api-key');
      }
      if (url.includes('/listings/active')) {
        const offset = new URL(url).searchParams.get('offset');
        if (offset === '0') {
          return jsonResponse({ count: 2, results: [first] });
        }
        return jsonResponse({ count: 2, results: [] });
      }
      throw new Error(`Unexpected ${url}`);
    };

    await expect(
      runSync({
        repoRoot,
        env: env(),
        fetchImpl,
        sleep: async () => undefined,
        log: () => undefined,
      }),
    ).rejects.toThrow(/empty page while count says more results remain/i);
    await expectLiveCatalogUnchanged(live.snapshotPath, live.mediaPath, live.snapshotText);
  });

  it('item 2: paginates non-empty pages until count is satisfied', async () => {
    const first = makeListing({ listing_id: 9000000101, title: 'Page one mug' });
    const second = makeListing({ listing_id: 9000000102, title: 'Page two mug' });
    const repoRoot = await makeRepo({ overlayIds: ['9000000101', '9000000102'] });

    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.startsWith('https://openapi.etsy.com/') && !apiHeadersOk(init)) {
        throw new Error('missing x-api-key');
      }
      if (url.includes('/listings/active')) {
        const offset = new URL(url).searchParams.get('offset');
        if (offset === '0') {
          return jsonResponse({ count: 2, results: [first] });
        }
        if (offset === '1') {
          return jsonResponse({ count: 2, results: [second] });
        }
        return jsonResponse({ count: 2, results: [] });
      }
      if (url.includes('/listings/batch')) {
        return jsonResponse({ count: 2, results: [first, second] });
      }
      if (url.startsWith('https://i.etsystatic.com/')) {
        return mediaResponse();
      }
      throw new Error(`Unexpected ${url}`);
    };

    const result = await runSync({
      repoRoot,
      env: env(),
      fetchImpl,
      sleep: async () => undefined,
      log: () => undefined,
      now: () => new Date('2026-12-30T12:00:00.000Z'),
      bootstrap: true,
    });

    expect(result.snapshot.listings.map((listing) => listing.listing_id)).toEqual([
      '9000000101',
      '9000000102',
    ]);
  });

  it('item 2: stops a stuck pagination loop without writing', async () => {
    const listing = makeListing({ listing_id: 9000000101 });
    const repoRoot = await makeRepo({ overlayIds: ['9000000101'] });
    const live = await seedLiveCatalog(repoRoot);
    let pages = 0;

    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.startsWith('https://openapi.etsy.com/') && !apiHeadersOk(init)) {
        throw new Error('missing x-api-key');
      }
      if (url.includes('/listings/active')) {
        pages += 1;
        return jsonResponse({ count: 10_000, results: [listing] });
      }
      throw new Error(`Unexpected ${url}`);
    };

    await expect(
      runSync({
        repoRoot,
        env: env(),
        fetchImpl,
        sleep: async () => undefined,
        log: () => undefined,
      }),
    ).rejects.toThrow(/pagination guard|collected/i);
    expect(pages).toBeGreaterThan(1);
    expect(pages).toBeLessThan(200);
    await expectLiveCatalogUnchanged(live.snapshotPath, live.mediaPath, live.snapshotText);
  });

  it('item 3: a previously retired ID that returns inactive stays out of the live catalog and is reported', async () => {
    const liveListing = makeListing({ listing_id: 9000000101 });
    const returnedInactive = makeListing({
      listing_id: 9000000104,
      title: 'Returned inactive cup',
      state: 'inactive',
      quantity: 0,
    });
    const repoRoot = await makeRepo({ overlayIds: ['9000000101'] });
    const previous = previousSnapshotFixture();
    previous.retired_listing_ids = ['9000000104'];
    await seedLiveCatalog(repoRoot, previous);
    const logs: string[] = [];

    const { result } = await runMockedSync(
      repoRoot,
      {
        discovered: [liveListing],
        batch: [liveListing, returnedInactive],
      },
      { log: (message) => logs.push(message) },
    );

    expect(result.snapshot.listings.map((listing) => listing.listing_id)).toEqual(['9000000101']);
    expect(result.snapshot.retired_listing_ids).toContain('9000000104');
    expect(result.report.returnedRetiredNonpublic).toEqual([
      { listing_id: '9000000104', state: 'inactive' },
    ]);
    expect(logs.join('\n')).toContain('Previously retired listings that returned in a nonpublic state:');
    expect(logs.join('\n')).toContain('9000000104 (inactive)');
  });

  it('item 4: a listing that turns private is hidden and the scan still succeeds', async () => {
    const liveListing = makeListing({ listing_id: 9000000101 });
    const turnedPrivate = makeListing({ listing_id: 9000000105, is_private: true });
    const repoRoot = await makeRepo({ overlayIds: ['9000000101', '9000000105'] });
    const previous = previousSnapshotFixture();
    previous.listings.push({
      listing_id: '9000000105',
      shop_id: SHOP_ID,
      title: 'Now private cup',
      description: 'Synthetic',
      state: 'active',
      quantity: 1,
      price: { amount: 4200, divisor: 100, currency_code: 'USD' },
      url: 'https://www.etsy.com/listing/9000000105/private',
      images: [],
    });
    await seedLiveCatalog(repoRoot, previous);

    const { result } = await runMockedSync(repoRoot, {
      discovered: [liveListing],
      batch: [liveListing, turnedPrivate],
    });

    expect(result.wrote).toBe(true);
    expect(result.snapshot.listings.map((listing) => listing.listing_id)).not.toContain('9000000105');
    expect(result.snapshot.retired_listing_ids).toContain('9000000105');
  });

  it('item 5: a media download failure leaves the previous snapshot and media untouched', async () => {
    const listing = makeListing({ listing_id: 9000000101 });
    const repoRoot = await makeRepo({ overlayIds: ['9000000101'] });
    const live = await seedLiveCatalog(repoRoot);

    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.startsWith('https://openapi.etsy.com/') && !apiHeadersOk(init)) {
        throw new Error('missing x-api-key');
      }
      if (url.includes('/listings/active')) {
        return jsonResponse({ count: 1, results: [listing] });
      }
      if (url.includes('/listings/batch')) {
        return jsonResponse({ count: 1, results: [listing] });
      }
      if (url.startsWith('https://i.etsystatic.com/')) {
        return jsonResponse({ error: 'media failed' }, 500);
      }
      throw new Error(`Unexpected ${url}`);
    };

    await expect(
      runSync({
        repoRoot,
        env: env(),
        fetchImpl,
        sleep: async () => undefined,
        log: () => undefined,
      }),
    ).rejects.toThrow(/Media download failed/);
    await expectLiveCatalogUnchanged(live.snapshotPath, live.mediaPath, live.snapshotText);
    expect(existsSync(path.join(repoRoot, 'data/etsy/.staging'))).toBe(false);
  });

  it('item 6: rejects media URLs that are not https etsystatic.com hosts', () => {
    expect(isAllowedMediaUrl('https://i.etsystatic.com/synthetic/1.png')).toBe(true);
    expect(isAllowedMediaUrl('https://v.etsystatic.com/video/1.mp4')).toBe(true);
    expect(isAllowedMediaUrl('https://etsystatic.com/synthetic/1.png')).toBe(true);
    expect(isAllowedMediaUrl('http://i.etsystatic.com/synthetic/1.png')).toBe(false);
    expect(isAllowedMediaUrl('https://i.etsystatic.com.evil.example/1.png')).toBe(false);
    expect(isAllowedMediaUrl('https://notetsystatic.com/1.png')).toBe(false);
    expect(isAllowedMediaUrl('https://user:pass@i.etsystatic.com/1.png')).toBe(false);
    expect(isAllowedMediaUrl('https://i.etsystatic.com:444/1.png')).toBe(false);
    expect(isAllowedMediaUrl('https://i.etsystatic.com:443/1.png')).toBe(false);
  });

  it('item 6: re-checks media redirects and refuses a hop off etsystatic.com', async () => {
    const listing = makeListing({
      listing_id: 9000000101,
      images: [
        {
          ...makeImage(9000000101, 9100000101),
          url_fullxfull: 'https://i.etsystatic.com/synthetic/9100000101.png',
        },
      ],
    });
    const repoRoot = await makeRepo({ overlayIds: ['9000000101'] });
    const live = await seedLiveCatalog(repoRoot);

    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.startsWith('https://openapi.etsy.com/') && !apiHeadersOk(init)) {
        throw new Error('missing x-api-key');
      }
      if (url.includes('/listings/active')) {
        return jsonResponse({ count: 1, results: [listing] });
      }
      if (url.includes('/listings/batch')) {
        return jsonResponse({ count: 1, results: [listing] });
      }
      if (url === 'https://i.etsystatic.com/synthetic/9100000101.png') {
        expect(init?.redirect).toBe('manual');
        return new Response(null, {
          status: 302,
          headers: { location: 'https://evil.example/steal.png' },
        });
      }
      throw new Error(`Unexpected ${url}`);
    };

    await expect(
      runSync({
        repoRoot,
        env: env(),
        fetchImpl,
        sleep: async () => undefined,
        log: () => undefined,
      }),
    ).rejects.toThrow(/etsystatic\.com/);
    await expectLiveCatalogUnchanged(live.snapshotPath, live.mediaPath, live.snapshotText);
  });

  it('item 6: follows a media redirect that stays on an etsystatic.com host', async () => {
    const listing = makeListing({ listing_id: 9000000101 });
    const repoRoot = await makeRepo({ overlayIds: ['9000000101'] });

    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.startsWith('https://openapi.etsy.com/') && !apiHeadersOk(init)) {
        throw new Error('missing x-api-key');
      }
      if (url.includes('/listings/active')) {
        return jsonResponse({ count: 1, results: [listing] });
      }
      if (url.includes('/listings/batch')) {
        return jsonResponse({ count: 1, results: [listing] });
      }
      if (url === listing.images[0]?.url_fullxfull) {
        return new Response(null, {
          status: 302,
          headers: { location: 'https://i.etsystatic.com/synthetic/redirected.png' },
        });
      }
      if (url === 'https://i.etsystatic.com/synthetic/redirected.png') {
        return mediaResponse();
      }
      throw new Error(`Unexpected ${url}`);
    };

    const result = await runSync({
      repoRoot,
      env: env(),
      fetchImpl,
      sleep: async () => undefined,
      log: () => undefined,
      now: () => new Date('2026-12-30T12:00:00.000Z'),
      bootstrap: true,
    });
    expect(result.wrote).toBe(true);
    expect(existsSync(path.join(repoRoot, 'data/media/9100000101.png'))).toBe(true);
  });

  it('item 7: rejects a whitespace-only title', async () => {
    const listing = makeListing({ title: '   ' });
    const repoRoot = await makeRepo({ overlayIds: ['9000000101'] });
    await expect(
      runMockedSync(repoRoot, { discovered: [listing], batch: [listing] }),
    ).rejects.toThrow(/Title must contain non-whitespace|failed validation/i);
    expect(existsSync(path.join(repoRoot, 'data/etsy/snapshot.json'))).toBe(false);
  });

  it('item 8: Retry-After 0 still waits the minimum backoff', async () => {
    const listing = makeListing();
    const repoRoot = await makeRepo({ overlayIds: ['9000000101'] });
    const sleep = vi.fn(async () => undefined);
    await runMockedSync(
      repoRoot,
      { discovered: [listing], batch: [listing], retryAfterOnce: '0' },
      { sleep },
    );
    expect(sleep).toHaveBeenCalledWith(MIN_RETRY_BACKOFF_MS);
    expect(sleep).not.toHaveBeenCalledWith(0);
  });

  it('item 8: a run of 429s stops after the retry cap', async () => {
    const repoRoot = await makeRepo();
    const sleep = vi.fn(async () => undefined);
    await expect(
      runMockedSync(repoRoot, { always429: true }, { sleep }),
    ).rejects.toThrow(/Rate limited after 3 retries/);
    expect(sleep).toHaveBeenCalledTimes(3);
  });

  it('item 9: fetches the union of discovered, overlay and archive IDs by batch ID', async () => {
    const discovered = makeListing({ listing_id: 9000000101, title: 'Discovered mug' });
    const overlayOnly = makeListing({ listing_id: 9000000102, title: 'Overlay-only mug' });
    const archiveOnly = makeListing({
      listing_id: 9000000103,
      title: 'Archive sold-out cup',
      state: 'sold_out',
      quantity: 0,
    });
    const repoRoot = await makeRepo({ overlayIds: ['9000000101', '9000000102'] });
    const previous = previousSnapshotFixture();
    previous.listings.push({
      listing_id: '9000000103',
      shop_id: SHOP_ID,
      title: 'Archive sold-out cup',
      description: 'Synthetic',
      state: 'sold_out',
      quantity: 0,
      price: { amount: 4200, divisor: 100, currency_code: 'USD' },
      url: 'https://www.etsy.com/listing/9000000103/archive',
      images: [],
    });
    await seedLiveCatalog(repoRoot, previous);

    const { result, calls } = await runMockedSync(repoRoot, {
      discovered: [discovered],
      batch: [discovered, overlayOnly, archiveOnly],
    });

    const batchCall = calls.find((url) => url.includes('/listings/batch'));
    expect(batchCall).toContain('9000000101');
    expect(batchCall).toContain('9000000102');
    expect(batchCall).toContain('9000000103');
    expect(result.snapshot.listings.map((listing) => listing.listing_id)).toEqual([
      '9000000101',
      '9000000102',
      '9000000103',
    ]);
  });

  it('item 9: rejects overlay buy links that are not https on karaftart.etsy.com', async () => {
    expect(isKaraftShareSaveUrl('https://karaftart.etsy.com/listing/9000000101/mug')).toBe(true);
    expect(isKaraftShareSaveUrl('https://www.etsy.com/listing/9000000101/mug')).toBe(false);
    expect(isKaraftShareSaveUrl('http://karaftart.etsy.com/listing/9000000101/mug')).toBe(false);
    expect(isKaraftShareSaveUrl('https://karaftart.etsy.com:444/listing/9000000101/mug')).toBe(false);
    expect(isKaraftShareSaveUrl('https://karaftart.etsy.com:443/listing/9000000101/mug')).toBe(false);
    expect(isAllowedMediaUrl('https://i.etsystatic.com:443/1.png')).toBe(false);

    const repoRoot = await makeRepo({ overlayIds: ['9000000101'] });
    await writeFile(
      path.join(repoRoot, 'src/content/pieces/piece-9000000101.md'),
      `---\netsyListingId: "9000000101"\ncategory: mugs\netsyShareSaveUrl: https://www.etsy.com/listing/9000000101/mug\n---\n\nSynthetic overlay.\n`,
      'utf8',
    );
    const listing = makeListing({ listing_id: 9000000101 });
    await expect(
      runMockedSync(repoRoot, { discovered: [listing], batch: [listing] }),
    ).rejects.toThrow(/karaftart\.etsy\.com/);
  });

  it('rejects an empty overlay buy URL and names the piece', async () => {
    const repoRoot = await makeRepo({ overlayIds: ['9000000101'] });
    await writeFile(
      path.join(repoRoot, 'src/content/pieces/piece-9000000101.md'),
      `---\netsyListingId: "9000000101"\ncategory: mugs\netsyShareSaveUrl: ""\n---\n\nSynthetic overlay.\n`,
      'utf8',
    );
    const listing = makeListing({ listing_id: 9000000101 });
    await expect(
      runMockedSync(repoRoot, { discovered: [listing], batch: [listing] }),
    ).rejects.toThrow(
      /Piece piece-9000000101 \(listing 9000000101\).*etsyShareSaveUrl is missing or not a usable URL/,
    );
  });

  it('rejects an explicit null overlay buy URL and names the piece', async () => {
    const repoRoot = await makeRepo({ overlayIds: ['9000000101'] });
    await writeFile(
      path.join(repoRoot, 'src/content/pieces/piece-9000000101.md'),
      `---\netsyListingId: "9000000101"\ncategory: mugs\netsyShareSaveUrl: null\n---\n\nSynthetic overlay.\n`,
      'utf8',
    );
    const listing = makeListing({ listing_id: 9000000101 });
    await expect(
      runMockedSync(repoRoot, { discovered: [listing], batch: [listing] }),
    ).rejects.toThrow(
      /Piece piece-9000000101 \(listing 9000000101\).*etsyShareSaveUrl is missing or not a usable URL/,
    );
  });
});

describe('T-007b round 2 swap recovery and validation', () => {
  const swapSteps = ['snapshot-backup', 'media-backup', 'media-install', 'snapshot-install'] as const;

  async function seedRetiredCatalog(repoRoot: string) {
    const previous = previousSnapshotFixture();
    previous.retired_listing_ids = ['9000000199'];
    previous.listings.push({
      listing_id: '9000000103',
      shop_id: SHOP_ID,
      title: 'Archive cup',
      description: 'Synthetic',
      state: 'sold_out',
      quantity: 0,
      price: { amount: 4200, divisor: 100, currency_code: 'USD' },
      url: 'https://www.etsy.com/listing/9000000103/archive',
      images: [],
    });
    return seedLiveCatalog(repoRoot, previous);
  }

  function successfulCatalogFetch(listing: ReturnType<typeof makeListing>, archive: ReturnType<typeof makeListing>) {
    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.startsWith('https://openapi.etsy.com/') && !apiHeadersOk(init)) {
        throw new Error('missing x-api-key');
      }
      if (url.includes('/listings/active')) {
        return jsonResponse({ count: 1, results: [listing] });
      }
      if (url.includes('/listings/batch')) {
        return jsonResponse({ count: 2, results: [listing, archive] });
      }
      if (url.includes('/listings/9000000199')) {
        return jsonResponse({ error: 'not found' }, 404);
      }
      if (url.startsWith('https://i.etsystatic.com/')) {
        return mediaResponse();
      }
      throw new Error(`Unexpected ${url}`);
    };
    return fetchImpl;
  }

  async function expectRetiredCatalogRestored(repoRoot: string) {
    const snapshotPath = path.join(repoRoot, 'data/etsy/snapshot.json');
    const mediaPath = path.join(repoRoot, 'data/media', PREVIOUS_MEDIA_NAME);
    expect(existsSync(snapshotPath)).toBe(true);
    const snapshot = JSON.parse(await readFile(snapshotPath, 'utf8')) as {
      retired_listing_ids: string[];
      listings: Array<{ listing_id: string }>;
    };
    expect(snapshot.retired_listing_ids).toEqual(['9000000199']);
    expect(snapshot.listings.map((listing) => listing.listing_id).sort()).toEqual([
      '9000000101',
      '9000000103',
    ]);
    expect(Buffer.compare(await readFile(mediaPath), PREVIOUS_MEDIA_BYTES)).toBe(0);
  }

  it.each(swapSteps)('restores the previous catalog after an interrupt following %s', async (step) => {
    const listing = makeListing({ listing_id: 9000000101 });
    const archive = makeListing({
      listing_id: 9000000103,
      title: 'Archive cup',
      state: 'sold_out',
      quantity: 0,
    });
    const repoRoot = await makeRepo({ overlayIds: ['9000000101'] });
    await seedRetiredCatalog(repoRoot);

    await expect(
      runSync({
        repoRoot,
        env: env(),
        fetchImpl: successfulCatalogFetch(listing, archive),
        sleep: async () => undefined,
        log: () => undefined,
        onSwapStep: async (current) => {
          if (current === step) {
            const error = new Error(`interrupted after ${step}`);
            error.name = 'InterruptedSwapError';
            throw error;
          }
        },
      }),
    ).rejects.toThrow(/interrupted after/);

    await runSync({
      repoRoot,
      env: env(),
      fetchImpl: async () => jsonResponse({ error: 'unavailable' }, 500),
      sleep: async () => undefined,
      log: () => undefined,
    }).catch(() => undefined);

    await expectRetiredCatalogRestored(repoRoot);
  });

  it.each(swapSteps)('rolls back only completed renames when %s fails', async (step) => {
    const listing = makeListing({ listing_id: 9000000101 });
    const archive = makeListing({
      listing_id: 9000000103,
      title: 'Archive cup',
      state: 'sold_out',
      quantity: 0,
    });
    const repoRoot = await makeRepo({ overlayIds: ['9000000101'] });
    await seedRetiredCatalog(repoRoot);
    let renameCount = 0;
    const failAt = swapSteps.indexOf(step) + 1;

    await expect(
      runSync({
        repoRoot,
        env: env(),
        fetchImpl: successfulCatalogFetch(listing, archive),
        sleep: async () => undefined,
        log: () => undefined,
        renameImpl: async (from, to) => {
          renameCount += 1;
          if (renameCount === failAt) {
            const error = new Error(`EIO during ${step}`);
            (error as NodeJS.ErrnoException).code = 'EIO';
            throw error;
          }
          await rename(from, to);
        },
      }),
    ).rejects.toThrow(/EIO/);

    await expectRetiredCatalogRestored(repoRoot);
  });

  it('allows a clean first run when data/etsy is empty and there are no overlays', async () => {
    const listing = makeListing({ listing_id: 9000000101 });
    const repoRoot = await makeRepo();
    const { result } = await runMockedSync(
      repoRoot,
      { discovered: [listing], batch: [listing] },
      { bootstrap: false },
    );
    expect(result.wrote).toBe(true);
    expect(existsSync(path.join(repoRoot, 'data/etsy/snapshot.json'))).toBe(true);
  });

  it('aborts when the previous snapshot is missing and overlays are present', async () => {
    const listing = makeListing({ listing_id: 9000000101 });
    const repoRoot = await makeRepo({ overlayIds: ['9000000101'] });
    await expect(
      runMockedSync(repoRoot, { discovered: [listing], batch: [listing] }, { bootstrap: false }),
    ).rejects.toThrow(/Previous snapshot is missing/);
    expect(existsSync(path.join(repoRoot, 'data/etsy/snapshot.json'))).toBe(false);
  });

  it('paginates small pages under the fixed page cap', async () => {
    const first = makeListing({ listing_id: 9000000101, title: 'Page one mug' });
    const second = makeListing({ listing_id: 9000000102, title: 'Page two mug' });
    const third = makeListing({ listing_id: 9000000103, title: 'Page three mug' });
    const repoRoot = await makeRepo({ overlayIds: ['9000000101', '9000000102', '9000000103'] });

    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.startsWith('https://openapi.etsy.com/') && !apiHeadersOk(init)) {
        throw new Error('missing x-api-key');
      }
      if (url.includes('/listings/active')) {
        const offset = Number(new URL(url).searchParams.get('offset') ?? '0');
        const pages = [first, second, third];
        const listing = pages[offset];
        return jsonResponse({ count: 3, results: listing ? [listing] : [] });
      }
      if (url.includes('/listings/batch')) {
        return jsonResponse({ count: 3, results: [first, second, third] });
      }
      if (url.startsWith('https://i.etsystatic.com/')) {
        return mediaResponse();
      }
      throw new Error(`Unexpected ${url}`);
    };

    const result = await runSync({
      repoRoot,
      env: env(),
      fetchImpl,
      sleep: async () => undefined,
      log: () => undefined,
      bootstrap: true,
      now: () => new Date('2026-12-30T12:00:00.000Z'),
    });
    expect(result.snapshot.listings).toHaveLength(3);
  });

  it('rejects a string discovery count without changing the live catalog', async () => {
    const repoRoot = await makeRepo({ overlayIds: ['9000000101'] });
    const live = await seedLiveCatalog(repoRoot);
    await expect(
      runSync({
        repoRoot,
        env: env(),
        fetchImpl: async (input, init) => {
          if (String(input).startsWith('https://openapi.etsy.com/') && !apiHeadersOk(init)) {
            throw new Error('missing x-api-key');
          }
          return jsonResponse({ count: '1', results: [makeListing()] });
        },
        sleep: async () => undefined,
        log: () => undefined,
      }),
    ).rejects.toThrow(/invalid count/i);
    await expectLiveCatalogUnchanged(live.snapshotPath, live.mediaPath, live.snapshotText);
  });

  it('rejects a missing or non-boolean is_private without changing the live catalog', async () => {
    const repoRoot = await makeRepo({ overlayIds: ['9000000101'] });
    const live = await seedLiveCatalog(repoRoot);
    const missing = makeListing({ listing_id: 9000000101 });
    delete (missing as { is_private?: boolean }).is_private;
    const nonBoolean = makeListing({ listing_id: 9000000101 });
    (nonBoolean as { is_private: unknown }).is_private = 'true';

    for (const listing of [missing, nonBoolean]) {
      await expect(
        runMockedSync(repoRoot, { discovered: [listing], batch: [listing] }),
      ).rejects.toThrow(/boolean is_private/);
      await expectLiveCatalogUnchanged(live.snapshotPath, live.mediaPath, live.snapshotText);
    }
  });

  it('rejects titles that are empty after stripping zero-width characters and NUL', async () => {
    const repoRoot = await makeRepo({ overlayIds: ['9000000101'] });
    const live = await seedLiveCatalog(repoRoot);
    for (const title of ['\u200B\u200B', '\u0000', '\u2060', '\uFEFF']) {
      const listing = makeListing({ listing_id: 9000000101, title });
      await expect(
        runMockedSync(repoRoot, { discovered: [listing], batch: [listing] }),
      ).rejects.toThrow(/visible characters|failed validation/i);
      await expectLiveCatalogUnchanged(live.snapshotPath, live.mediaPath, live.snapshotText);
    }
  });
});

describe('T-007c rate safety and recovery', () => {
  it('SH-01: waits for the larger of Retry-After and the exponential fallback', async () => {
    const listing = makeListing();
    const repoRoot = await makeRepo({ overlayIds: ['9000000101'] });
    const sleep = vi.fn(async () => undefined);
    await runMockedSync(
      repoRoot,
      { discovered: [listing], batch: [listing], retryAfterOnce: '5' },
      { sleep },
    );
    expect(sleep).toHaveBeenCalledWith(5000);
  });

  it('SH-01: aborts without writing when Retry-After asks for more than 60 seconds', async () => {
    const repoRoot = await makeRepo({ overlayIds: ['9000000101'] });
    const live = await seedLiveCatalog(repoRoot);
    const sleep = vi.fn(async () => undefined);
    await expect(
      runSync({
        repoRoot,
        env: env(),
        fetchImpl: async (input, init) => {
          if (String(input).startsWith('https://openapi.etsy.com/') && !apiHeadersOk(init)) {
            throw new Error('missing x-api-key');
          }
          return jsonResponse({ error: 'rate limited' }, 429, { 'retry-after': '90' });
        },
        sleep,
        log: () => undefined,
      }),
    ).rejects.toThrow(/Retry-After of 90000 ms exceeds/);
    expect(sleep).not.toHaveBeenCalled();
    await expectLiveCatalogUnchanged(live.snapshotPath, live.mediaPath, live.snapshotText);
  });

  it('SH-02: aborts without writing when the per-run request budget is exhausted', async () => {
    const listing = makeListing({ listing_id: 9000000101 });
    const repoRoot = await makeRepo({ overlayIds: ['9000000101'] });
    const live = await seedLiveCatalog(repoRoot);
    let requests = 0;
    await expect(
      runSync({
        repoRoot,
        env: env(),
        requestBudget: 1,
        fetchImpl: async (input, init) => {
          requests += 1;
          const url = String(input);
          if (url.startsWith('https://openapi.etsy.com/') && !apiHeadersOk(init)) {
            throw new Error('missing x-api-key');
          }
          if (url.includes('/listings/active')) {
            return jsonResponse({ count: 1, results: [listing] });
          }
          throw new Error(`Unexpected ${url}`);
        },
        sleep: async () => undefined,
        log: () => undefined,
      }),
    ).rejects.toThrow(/Request budget of 1 exhausted/);
    expect(requests).toBe(1);
    await expectLiveCatalogUnchanged(live.snapshotPath, live.mediaPath, live.snapshotText);
  });

  it('writes the swap journal atomically and recovers from a corrupt journal with --recover', async () => {
    const repoRoot = await makeRepo({ overlayIds: ['9000000101'] });
    const live = await seedLiveCatalog(repoRoot);
    await mkdir(path.join(repoRoot, 'data/etsy'), { recursive: true });
    await writeFile(path.join(repoRoot, 'data/etsy/swap-journal.json'), '{not-json', 'utf8');
    await rename(live.snapshotPath, `${live.snapshotPath}.bak`);

    await expect(
      runSync({
        repoRoot,
        env: env(),
        fetchImpl: async () => jsonResponse({ error: 'unavailable' }, 500),
        sleep: async () => undefined,
        log: () => undefined,
      }),
    ).rejects.toThrow(/Swap journal .* unreadable.*--recover/);
    expect(existsSync(live.snapshotPath)).toBe(false);
    expect(existsSync(`${live.snapshotPath}.bak`)).toBe(true);

    const logs: string[] = [];
    await recoverCatalog({
      repoRoot,
      log: (message) => logs.push(message),
    });
    expect(logs.join('\n')).toContain('swap journal: unreadable');
    expect(await readFile(live.snapshotPath, 'utf8')).toBe(live.snapshotText);
    expect(existsSync(path.join(repoRoot, 'data/etsy/swap-journal.json'))).toBe(false);

    const listing = makeListing({ listing_id: 9000000101 });
    const { result } = await runMockedSync(repoRoot, {
      discovered: [listing],
      batch: [listing],
    });
    expect(result.wrote).toBe(true);
  });

  it('dry-run never recovers, moves or deletes files', async () => {
    const repoRoot = await makeRepo({ overlayIds: ['9000000101'] });
    const live = await seedLiveCatalog(repoRoot);
    await rename(live.snapshotPath, `${live.snapshotPath}.bak`);
    const listing = makeListing({ listing_id: 9000000101 });
    const logs: string[] = [];

    await expect(
      runMockedSync(
        repoRoot,
        { discovered: [listing], batch: [listing] },
        { dryRun: true, bootstrap: false, log: (message) => logs.push(message) },
      ),
    ).rejects.toThrow(/Previous snapshot is missing/);

    expect(existsSync(live.snapshotPath)).toBe(false);
    expect(existsSync(`${live.snapshotPath}.bak`)).toBe(true);
    expect(await readFile(`${live.snapshotPath}.bak`, 'utf8')).toBe(live.snapshotText);
    expect(Buffer.compare(await readFile(live.mediaPath), PREVIOUS_MEDIA_BYTES)).toBe(0);
    expect(logs.join('\n')).toContain('Dry run: recovery, staging cleanup and snapshot writes are skipped.');
  });

  it('does not treat a missing snapshot with only data/media present as a clean first run', async () => {
    const listing = makeListing({ listing_id: 9000000101 });
    const repoRoot = await makeRepo();
    await mkdir(path.join(repoRoot, 'data/media'), { recursive: true });
    await writeFile(path.join(repoRoot, 'data/media', PREVIOUS_MEDIA_NAME), PREVIOUS_MEDIA_BYTES);

    await expect(
      runMockedSync(repoRoot, { discovered: [listing], batch: [listing] }, { bootstrap: false }),
    ).rejects.toThrow(/media directory/);
    expect(existsSync(path.join(repoRoot, 'data/etsy/snapshot.json'))).toBe(false);
    expect(Buffer.compare(
      await readFile(path.join(repoRoot, 'data/media', PREVIOUS_MEDIA_NAME)),
      PREVIOUS_MEDIA_BYTES,
    )).toBe(0);
  });

  it('skips re-downloading media when the recorded URL is unchanged', async () => {
    const listing = makeListing({ listing_id: 9000000101 });
    const repoRoot = await makeRepo({ overlayIds: ['9000000101'] });
    await runMockedSync(repoRoot, { discovered: [listing], batch: [listing] });

    let mediaRequests = 0;
    const { result } = await runSync({
      repoRoot,
      env: env(),
      fetchImpl: async (input, init) => {
        const url = String(input);
        if (url.startsWith('https://openapi.etsy.com/') && !apiHeadersOk(init)) {
          throw new Error('missing x-api-key');
        }
        if (url.includes('/listings/active')) {
          return jsonResponse({ count: 1, results: [listing] });
        }
        if (url.includes('/listings/batch')) {
          return jsonResponse({ count: 1, results: [listing] });
        }
        if (url.startsWith('https://i.etsystatic.com/')) {
          mediaRequests += 1;
          return mediaResponse();
        }
        throw new Error(`Unexpected ${url}`);
      },
      sleep: async () => undefined,
      log: () => undefined,
      now: () => new Date('2026-12-30T13:00:00.000Z'),
    }).then((syncResult) => ({ result: syncResult }));

    expect(mediaRequests).toBe(0);
    expect(result.wrote).toBe(true);
    expect(existsSync(path.join(repoRoot, 'data/media/9100000101.png'))).toBe(true);
    const snapshot = JSON.parse(
      await readFile(path.join(repoRoot, 'data/etsy/snapshot.json'), 'utf8'),
    ) as { listings: Array<{ images: Array<{ sha256?: string; byte_size?: number }> }> };
    expect(snapshot.listings[0]?.images[0]?.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(snapshot.listings[0]?.images[0]?.byte_size).toBe(PNG_BYTES.length);
  });

  it.each([
    ['corrupt content', async (mediaPath: string) => writeFile(mediaPath, 'CORRUPT')],
    ['an empty file', async (mediaPath: string) => writeFile(mediaPath, '')],
    [
      'a directory at the path',
      async (mediaPath: string) => {
        await rm(mediaPath, { force: true });
        await mkdir(mediaPath);
      },
    ],
  ])('re-downloads media when the cached file is %s', async (_label, tamper) => {
    const listing = makeListing({ listing_id: 9000000101 });
    const repoRoot = await makeRepo({ overlayIds: ['9000000101'] });
    await runMockedSync(repoRoot, { discovered: [listing], batch: [listing] });
    const mediaPath = path.join(repoRoot, 'data/media/9100000101.png');
    await tamper(mediaPath);

    let mediaRequests = 0;
    const result = await runSync({
      repoRoot,
      env: env(),
      fetchImpl: async (input, init) => {
        const url = String(input);
        if (url.startsWith('https://openapi.etsy.com/') && !apiHeadersOk(init)) {
          throw new Error('missing x-api-key');
        }
        if (url.includes('/listings/active')) {
          return jsonResponse({ count: 1, results: [listing] });
        }
        if (url.includes('/listings/batch')) {
          return jsonResponse({ count: 1, results: [listing] });
        }
        if (url.startsWith('https://i.etsystatic.com/')) {
          mediaRequests += 1;
          return mediaResponse();
        }
        throw new Error(`Unexpected ${url}`);
      },
      sleep: async () => undefined,
      log: () => undefined,
      now: () => new Date('2026-12-30T13:00:00.000Z'),
    });

    expect(mediaRequests).toBe(1);
    expect(result.wrote).toBe(true);
    expect(Buffer.compare(await readFile(mediaPath), PNG_BYTES)).toBe(0);
  });

  it('keeps --recover --dry-run inspect-only', async () => {
    const repoRoot = await makeRepo({ overlayIds: ['9000000101'] });
    const live = await seedLiveCatalog(repoRoot);
    await rename(live.snapshotPath, `${live.snapshotPath}.bak`);
    const logs: string[] = [];

    await recoverCatalog({
      repoRoot,
      dryRun: true,
      log: (message) => logs.push(message),
    });

    expect(existsSync(live.snapshotPath)).toBe(false);
    expect(await readFile(`${live.snapshotPath}.bak`, 'utf8')).toBe(live.snapshotText);
    expect(logs.join('\n')).toContain('Dry run: recovery inspection only; no files were changed.');
  });

  it('clamps the request budget to 1..1000 and treats an empty value as 500', async () => {
    expect(resolveRequestBudget(undefined, '')).toBe(DEFAULT_REQUEST_BUDGET);
    expect(resolveRequestBudget(undefined, '500')).toBe(500);
    expect(() => resolveRequestBudget(undefined, '0')).toThrow(/1 to 1000/);
    expect(() => resolveRequestBudget(undefined, '1001')).toThrow(/1 to 1000/);
    expect(() => resolveRequestBudget(undefined, '1000000000')).toThrow(/1 to 1000/);
  });

  it('waits for a Retry-After HTTP date', async () => {
    const listing = makeListing();
    const repoRoot = await makeRepo({ overlayIds: ['9000000101'] });
    const sleep = vi.fn(async () => undefined);
    const retryAt = new Date(Date.now() + 5000).toUTCString();
    let served429 = false;
    await runSync({
      repoRoot,
      env: env(),
      bootstrap: true,
      fetchImpl: async (input, init) => {
        const url = String(input);
        if (url.startsWith('https://openapi.etsy.com/') && !apiHeadersOk(init)) {
          throw new Error('missing x-api-key');
        }
        if (!served429) {
          served429 = true;
          return jsonResponse({ error: 'rate limited' }, 429, { 'retry-after': retryAt });
        }
        if (url.includes('/listings/active')) {
          return jsonResponse({ count: 1, results: [listing] });
        }
        if (url.includes('/listings/batch')) {
          return jsonResponse({ count: 1, results: [listing] });
        }
        if (url.startsWith('https://i.etsystatic.com/')) {
          return mediaResponse();
        }
        throw new Error(`Unexpected ${url}`);
      },
      sleep,
      log: () => undefined,
    });
    expect(sleep).toHaveBeenCalled();
    const waited = Number(sleep.mock.calls.at(0)?.at(0) ?? 0);
    expect(waited).toBeGreaterThanOrEqual(1000);
    expect(waited).toBeLessThanOrEqual(6000);
  });

  it('retries a 429 on a media request', async () => {
    const listing = makeListing({ listing_id: 9000000101 });
    const repoRoot = await makeRepo({ overlayIds: ['9000000101'] });
    const sleep = vi.fn(async () => undefined);
    let mediaAttempts = 0;
    const result = await runSync({
      repoRoot,
      env: env(),
      bootstrap: true,
      fetchImpl: async (input, init) => {
        const url = String(input);
        if (url.startsWith('https://openapi.etsy.com/') && !apiHeadersOk(init)) {
          throw new Error('missing x-api-key');
        }
        if (url.includes('/listings/active')) {
          return jsonResponse({ count: 1, results: [listing] });
        }
        if (url.includes('/listings/batch')) {
          return jsonResponse({ count: 1, results: [listing] });
        }
        if (url.startsWith('https://i.etsystatic.com/')) {
          mediaAttempts += 1;
          if (mediaAttempts === 1) {
            return jsonResponse({ error: 'rate limited' }, 429, { 'retry-after': '2' });
          }
          return mediaResponse();
        }
        throw new Error(`Unexpected ${url}`);
      },
      sleep,
      log: () => undefined,
    });
    expect(mediaAttempts).toBe(2);
    expect(sleep).toHaveBeenCalledWith(2000);
    expect(result.wrote).toBe(true);
  });

  it('aborts when the request budget runs out during a retry', async () => {
    const repoRoot = await makeRepo({ overlayIds: ['9000000101'] });
    const live = await seedLiveCatalog(repoRoot);
    await expect(
      runSync({
        repoRoot,
        env: env(),
        requestBudget: 1,
        fetchImpl: async (input, init) => {
          if (String(input).startsWith('https://openapi.etsy.com/') && !apiHeadersOk(init)) {
            throw new Error('missing x-api-key');
          }
          return jsonResponse({ error: 'rate limited' }, 429, { 'retry-after': '1' });
        },
        sleep: async () => undefined,
        log: () => undefined,
      }),
    ).rejects.toThrow(/Request budget of 1 exhausted/);
    await expectLiveCatalogUnchanged(live.snapshotPath, live.mediaPath, live.snapshotText);
  });

  it('aborts when the request budget runs out during a media redirect', async () => {
    const listing = makeListing({ listing_id: 9000000101 });
    const repoRoot = await makeRepo({ overlayIds: ['9000000101'] });
    const live = await seedLiveCatalog(repoRoot);
    await expect(
      runSync({
        repoRoot,
        env: env(),
        requestBudget: 3,
        fetchImpl: async (input, init) => {
          const url = String(input);
          if (url.startsWith('https://openapi.etsy.com/') && !apiHeadersOk(init)) {
            throw new Error('missing x-api-key');
          }
          if (url.includes('/listings/active')) {
            return jsonResponse({ count: 1, results: [listing] });
          }
          if (url.includes('/listings/batch')) {
            return jsonResponse({ count: 1, results: [listing] });
          }
          if (url === listing.images[0]?.url_fullxfull) {
            return new Response(null, {
              status: 302,
              headers: { location: 'https://i.etsystatic.com/synthetic/redirected.png' },
            });
          }
          throw new Error(`Unexpected ${url}`);
        },
        sleep: async () => undefined,
        log: () => undefined,
      }),
    ).rejects.toThrow(/Request budget of 3 exhausted/);
    await expectLiveCatalogUnchanged(live.snapshotPath, live.mediaPath, live.snapshotText);
  });
});
