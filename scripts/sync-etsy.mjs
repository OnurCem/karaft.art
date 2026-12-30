#!/usr/bin/env node
/**
 * Build-local Etsy catalog sync (ADR 0001, ADR 0003, ADR 0006).
 *
 * Discovers active listings, unions overlay and previously published IDs,
 * fetches each ID through the public batch endpoint, downloads media keyed by
 * asset ID, and writes a snapshot only after a complete successful scan.
 *
 * Absence from findAllActiveListingsByShop never marks a listing sold out,
 * hidden, or retired. State and quantity come only from the by-ID lookup.
 * A previously published ID is retired only after a confirmed 404 from the
 * individual lookup, or after a definitive nonpublic or private state on a
 * complete successful scan. Auth errors, 5xx, 429, timeouts and malformed
 * JSON abort the scan and leave the previous snapshot and media untouched.
 *
 * Credentials come from the environment or the repo-root `.env` file and are
 * never logged.
 */

import { createHash } from 'node:crypto';
import { copyFile, mkdir, open, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parse as parseYaml } from 'yaml';
import { z } from 'astro/zod';

export const ETSY_API_BASE = 'https://openapi.etsy.com/v3/application';
export const DEFAULT_SHOP_ID = '38820490';
export const BATCH_SIZE = 100;
export const ACTIVE_PAGE_SIZE = 100;
export const RETRY_CAP = 3;
export const MIN_RETRY_BACKOFF_MS = 1_000;
export const MAX_RETRY_BACKOFF_MS = 60_000;
export const REQUEST_TIMEOUT_MS = 15_000;
export const MEDIA_ASPECT = 3 / 2;
export const RATIO_TOLERANCE = 0.01;
export const MAX_MEDIA_REDIRECTS = 5;
/** Fixed discovery page cap. Does not grow with `count`. */
export const MAX_ACTIVE_PAGES = 100;
export const KARAFT_ETSY_HOST = 'karaftart.etsy.com';
export const SWAP_JOURNAL_NAME = 'swap-journal.json';
/** Fixed per-run cap covering API calls, retries, media requests and redirects. */
export const DEFAULT_REQUEST_BUDGET = 500;
export const MAX_REQUEST_BUDGET = 1000;

const FRONTMATTER_PATTERN = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/;
const DIGIT_ID_PATTERN = /^\d+$/;
const ISO_CURRENCY_PATTERN = /^[A-Z]{3}$/;
const PUBLISHED_STATES = new Set(['active', 'sold_out']);
const NONPUBLIC_STATES = new Set(['inactive', 'draft', 'expired', 'removed']);

/** ISO 4217 alphabetic codes used to reject look-alike currency strings. */
const ISO_4217_CODES = new Set([
  'AED', 'AFN', 'ALL', 'AMD', 'ANG', 'AOA', 'ARS', 'AUD', 'AWG', 'AZN',
  'BAM', 'BBD', 'BDT', 'BGN', 'BHD', 'BIF', 'BMD', 'BND', 'BOB', 'BRL',
  'BSD', 'BTN', 'BWP', 'BYN', 'BZD', 'CAD', 'CDF', 'CHF', 'CLP', 'CNY',
  'COP', 'CRC', 'CUP', 'CVE', 'CZK', 'DJF', 'DKK', 'DOP', 'DZD', 'EGP',
  'ERN', 'ETB', 'EUR', 'FJD', 'FKP', 'GBP', 'GEL', 'GHS', 'GIP', 'GMD',
  'GNF', 'GTQ', 'GYD', 'HKD', 'HNL', 'HTG', 'HUF', 'IDR', 'ILS', 'INR',
  'IQD', 'IRR', 'ISK', 'JMD', 'JOD', 'JPY', 'KES', 'KGS', 'KHR', 'KMF',
  'KPW', 'KRW', 'KWD', 'KYD', 'KZT', 'LAK', 'LBP', 'LKR', 'LRD', 'LSL',
  'LYD', 'MAD', 'MDL', 'MGA', 'MKD', 'MMK', 'MNT', 'MOP', 'MRU', 'MUR',
  'MVR', 'MWK', 'MXN', 'MYR', 'MZN', 'NAD', 'NGN', 'NIO', 'NOK', 'NPR',
  'NZD', 'OMR', 'PAB', 'PEN', 'PGK', 'PHP', 'PKR', 'PLN', 'PYG', 'QAR',
  'RON', 'RSD', 'RUB', 'RWF', 'SAR', 'SBD', 'SCR', 'SDG', 'SEK', 'SGD',
  'SHP', 'SLE', 'SOS', 'SRD', 'SSP', 'STN', 'SVC', 'SYP', 'SZL', 'THB',
  'TJS', 'TMT', 'TND', 'TOP', 'TRY', 'TTD', 'TWD', 'TZS', 'UAH', 'UGX',
  'USD', 'UYU', 'UZS', 'VES', 'VND', 'VUV', 'WST', 'XAF', 'XCD', 'XOF',
  'XPF', 'YER', 'ZAR', 'ZMW', 'ZWL',
]);

export class SyncError extends Error {
  /**
   * @param {string} message
   * @param {{ code?: string, exitCode?: number }} [options]
   */
  constructor(message, options = {}) {
    super(message);
    this.name = 'SyncError';
    this.code = options.code ?? 'SYNC_FAILED';
    this.exitCode = options.exitCode ?? 1;
  }
}

/**
 * Accept only https URLs whose host is etsy.com or a subdomain of etsy.com.
 * Look-alikes such as etsy.com.evil.example are rejected.
 *
 * @param {unknown} value
 * @returns {boolean}
 */
export function isAllowedEtsyUrl(value) {
  if (typeof value !== 'string' || value.trim() === '') {
    return false;
  }

  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'https:') {
    return false;
  }

  if (urlHasUserinfoOrPort(value, parsed)) {
    return false;
  }

  const host = parsed.hostname.toLowerCase();
  return host === 'etsy.com' || host.endsWith('.etsy.com');
}

/**
 * Reject userinfo and any explicit port, including the default `:443`,
 * which `URL` normalizes away.
 *
 * @param {string} value
 * @param {URL} parsed
 * @returns {boolean}
 */
function urlHasUserinfoOrPort(value, parsed) {
  return (
    parsed.username !== '' ||
    parsed.password !== '' ||
    parsed.port !== '' ||
    /^https:\/\/[^/?#]*:\d+/i.test(value)
  );
}

/**
 * Production buy links must be https on karaftart.etsy.com with no userinfo
 * and no port (ADR 0006).
 *
 * @param {unknown} value
 * @returns {boolean}
 */
export function isKaraftShareSaveUrl(value) {
  if (typeof value !== 'string' || value.trim() === '') {
    return false;
  }

  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return false;
  }

  return (
    parsed.protocol === 'https:' &&
    parsed.hostname === KARAFT_ETSY_HOST &&
    !urlHasUserinfoOrPort(value, parsed)
  );
}

/**
 * Overlay buy URLs must name the same listing as the overlay and stay a
 * clean https Share & Save listing link.
 *
 * @param {string} filename
 * @param {string} listingId
 * @param {unknown} value
 * @returns {string | null}
 */
function overlayBuyUrlError(filename, listingId, value) {
  const piece = filename.replace(/\.md$/, '');
  const prefix = `Overlay ${piece} (listing ${listingId})`;

  if (typeof value !== 'string' || value.trim() === '' || value !== value.trim()) {
    return `${prefix}: etsyShareSaveUrl is missing or not a usable URL.`;
  }

  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return `${prefix}: etsyShareSaveUrl is not a valid URL.`;
  }

  if (parsed.protocol !== 'https:') {
    return `${prefix}: etsyShareSaveUrl must use https on ${KARAFT_ETSY_HOST}.`;
  }
  if (parsed.hostname !== KARAFT_ETSY_HOST) {
    return `${prefix}: etsyShareSaveUrl must be an https URL on ${KARAFT_ETSY_HOST} without userinfo or a port.`;
  }
  if (parsed.username !== '' || parsed.password !== '') {
    return `${prefix}: etsyShareSaveUrl must not contain userinfo.`;
  }
  if (urlHasUserinfoOrPort(value, parsed)) {
    return `${prefix}: etsyShareSaveUrl must not contain a port.`;
  }
  if (value.includes('?') || parsed.search !== '') {
    return `${prefix}: etsyShareSaveUrl must not contain a query string.`;
  }
  if (value.includes('#') || parsed.hash !== '') {
    return `${prefix}: etsyShareSaveUrl must not contain a fragment.`;
  }

  const match = /^\/listing\/(\d+)(?:\/|$)/.exec(parsed.pathname);
  const urlListingId = match?.[1] ?? null;
  if (!urlListingId) {
    return `${prefix}: etsyShareSaveUrl has no parseable /listing/<id>/ path.`;
  }
  if (urlListingId !== listingId) {
    return `${prefix}: etsyShareSaveUrl listing ID ${urlListingId} does not match piece listing ID ${listingId}.`;
  }

  return null;
}

/**
 * Media downloads must use https on etsystatic.com or a subdomain.
 * Userinfo, ports, look-alike hosts and non-https URLs are rejected.
 *
 * @param {unknown} value
 * @returns {boolean}
 */
export function isAllowedMediaUrl(value) {
  if (typeof value !== 'string' || value.trim() === '') {
    return false;
  }

  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'https:') {
    return false;
  }
  if (urlHasUserinfoOrPort(value, parsed)) {
    return false;
  }

  const host = parsed.hostname.toLowerCase();
  return host === 'etsystatic.com' || host.endsWith('.etsystatic.com');
}

/**
 * @param {unknown} value
 * @returns {string}
 */
export function toDigitId(value) {
  if (typeof value === 'number' && Number.isInteger(value) && value > 0) {
    return String(value);
  }
  if (typeof value === 'string' && DIGIT_ID_PATTERN.test(value)) {
    return value;
  }
  throw new SyncError(`Invalid listing or asset ID: ${String(value)}`, {
    code: 'INVALID_ID',
  });
}

const moneySchema = z.strictObject({
  amount: z.number().int().positive(),
  divisor: z.number().int().positive(),
  currency_code: z
    .string()
    .regex(ISO_CURRENCY_PATTERN, 'Currency must be an ISO 4217 alphabetic code')
    .refine((code) => ISO_4217_CODES.has(code), 'Currency must be a valid ISO 4217 code'),
});

const snapshotImageSchema = z.strictObject({
  listing_image_id: z.string().regex(DIGIT_ID_PATTERN),
  rank: z.number().int().positive(),
  url_fullxfull: z.string().refine(isAllowedMediaUrl, 'Image URL must be https'),
  full_width: z.number().int().positive().nullable().optional(),
  full_height: z.number().int().positive().nullable().optional(),
  alt_text: z.string().nullable().optional(),
  hex_code: z.string().nullable().optional(),
  local_path: z.string().min(1).optional(),
  etag: z.string().min(1).optional(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  byte_size: z.number().int().nonnegative().optional(),
});

const snapshotVideoSchema = z.strictObject({
  video_id: z.string().regex(DIGIT_ID_PATTERN),
  video_url: z.string().refine(isAllowedMediaUrl, 'Video URL must be https'),
  thumbnail_url: z.string().refine(isAllowedMediaUrl, 'Poster URL must be https'),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  video_state: z.enum(['active', 'inactive', 'deleted', 'flagged']),
  local_path: z.string().min(1).optional(),
  local_poster_path: z.string().min(1).optional(),
  etag: z.string().min(1).optional(),
  poster_etag: z.string().min(1).optional(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  byte_size: z.number().int().nonnegative().optional(),
  poster_sha256: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  poster_byte_size: z.number().int().nonnegative().optional(),
});

export const syncListingSchema = z
  .strictObject({
    listing_id: z.string().regex(DIGIT_ID_PATTERN),
    shop_id: z.string().regex(DIGIT_ID_PATTERN),
    title: z
      .string()
      .refine(
        (value) => hasVisibleTitle(value),
        'Title must contain visible characters after removing whitespace, controls and zero-width marks',
      ),
    description: z.string(),
    state: z.enum(['active', 'sold_out']),
    quantity: z.number().int().nonnegative(),
    price: moneySchema.nullable().optional(),
    url: z.string().refine(isAllowedEtsyUrl, 'Listing URL must be https on etsy.com or a subdomain'),
    images: z.array(snapshotImageSchema),
    videos: z.array(snapshotVideoSchema).optional(),
    item_weight: z.number().positive().nullable().optional(),
    item_weight_unit: z.enum(['oz', 'lb', 'g', 'kg']).nullable().optional(),
    item_length: z.number().positive().nullable().optional(),
    item_width: z.number().positive().nullable().optional(),
    item_height: z.number().positive().nullable().optional(),
    item_dimensions_unit: z
      .enum(['in', 'ft', 'mm', 'cm', 'm', 'yd', 'inches'])
      .nullable()
      .optional(),
    taxonomy_id: z.number().int().positive().nullable().optional(),
    shop_section_id: z.string().regex(DIGIT_ID_PATTERN).nullable().optional(),
    tags: z.array(z.string()).optional(),
    readiness_state_id: z.string().regex(DIGIT_ID_PATTERN).nullable().optional(),
    has_variations: z.boolean().optional(),
    is_private: z.literal(false),
  })
  .superRefine((listing, ctx) => {
    if (listing.state === 'active' && listing.quantity <= 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['quantity'],
        message: `Listing ${listing.listing_id} is active with quantity ${listing.quantity}`,
      });
    }
    if (listing.state === 'sold_out' && listing.quantity !== 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['quantity'],
        message: `Listing ${listing.listing_id} is sold_out with quantity ${listing.quantity}`,
      });
    }
    if (listing.state === 'active' && (listing.price == null)) {
      ctx.addIssue({
        code: 'custom',
        path: ['price'],
        message: `Active listing ${listing.listing_id} is missing a public price`,
      });
    }
  });

export const syncSnapshotSchema = z
  .strictObject({
    shop_id: z.string().regex(DIGIT_ID_PATTERN),
    generated_at: z.iso.datetime(),
    listings: z.array(syncListingSchema),
    retired_listing_ids: z.array(z.string().regex(DIGIT_ID_PATTERN)).default([]),
  })
  .superRefine((snapshot, ctx) => {
    const seen = new Set();
    for (const [index, listing] of snapshot.listings.entries()) {
      if (seen.has(listing.listing_id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['listings', index, 'listing_id'],
          message: `Duplicate listing ID ${listing.listing_id}`,
        });
      }
      seen.add(listing.listing_id);

      if (listing.shop_id !== snapshot.shop_id) {
        ctx.addIssue({
          code: 'custom',
          path: ['listings', index, 'shop_id'],
          message: `Listing ${listing.listing_id} shop_id ${listing.shop_id} does not match snapshot shop_id ${snapshot.shop_id}`,
        });
      }
    }

    const retiredSeen = new Set();
    for (const [index, retiredId] of snapshot.retired_listing_ids.entries()) {
      if (retiredSeen.has(retiredId)) {
        ctx.addIssue({
          code: 'custom',
          path: ['retired_listing_ids', index],
          message: `Duplicate retired listing ID ${retiredId}`,
        });
      }
      retiredSeen.add(retiredId);

      if (seen.has(retiredId)) {
        ctx.addIssue({
          code: 'custom',
          path: ['retired_listing_ids', index],
          message: `Listing ID ${retiredId} is both listed and retired`,
        });
      }
    }
  });

const INVISIBLE_TITLE_PATTERN =
  /[\u0000-\u001F\u007F-\u009F\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\u2800\uFEFF]/g;

/**
 * @param {string} value
 * @returns {boolean}
 */
export function hasVisibleTitle(value) {
  return value.replace(INVISIBLE_TITLE_PATTERN, '').trim().length > 0;
}

/**
 * @param {unknown} snapshot
 * @returns {z.infer<typeof syncSnapshotSchema>}
 */
export function validateSyncSnapshot(snapshot) {
  const result = syncSnapshotSchema.safeParse(snapshot);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'snapshot'}: ${issue.message}`)
      .join('; ');
    throw new SyncError(`Snapshot validation failed: ${details}`, {
      code: 'VALIDATION_FAILED',
    });
  }
  return result.data;
}

/**
 * Load KEY=VALUE pairs from a `.env` file without overriding existing env vars.
 *
 * @param {string} filePath
 * @param {NodeJS.ProcessEnv} [env]
 */
export function loadEnvFile(filePath, env = process.env) {
  if (!existsSync(filePath)) {
    return;
  }

  const raw = readFileSync(filePath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('#')) {
      continue;
    }
    const separator = trimmed.indexOf('=');
    if (separator <= 0) {
      continue;
    }
    const key = trimmed.slice(0, separator).trim();
    let value = trimmed.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (env[key] === undefined) {
      env[key] = value;
    }
  }
}

/**
 * @param {NodeJS.ProcessEnv} env
 * @returns {{ keystring: string, sharedSecret: string, shopId: string }}
 */
export function readCredentials(env) {
  const keystring = env.ETSY_API_KEYSTRING?.trim() ?? '';
  const sharedSecret = env.ETSY_SHARED_SECRET?.trim() ?? '';
  const shopId = (env.ETSY_SHOP_ID?.trim() || DEFAULT_SHOP_ID);

  if (keystring === '' || sharedSecret === '') {
    throw new SyncError('Missing ETSY_API_KEYSTRING or ETSY_SHARED_SECRET.', {
      code: 'AUTH_CONFIG',
    });
  }
  if (!DIGIT_ID_PATTERN.test(shopId)) {
    throw new SyncError('ETSY_SHOP_ID must be a numeric shop ID.', {
      code: 'AUTH_CONFIG',
    });
  }

  return { keystring, sharedSecret, shopId };
}

/**
 * @param {string} repoRoot
 * @returns {Promise<string[]>}
 */
export async function readOverlayListingIds(repoRoot) {
  const piecesDir = path.join(repoRoot, 'src/content/pieces');
  let filenames = [];
  try {
    filenames = (await readdir(piecesDir)).filter((name) => name.endsWith('.md')).sort();
  } catch (error) {
    if (isNotFoundError(error)) {
      return [];
    }
    throw error;
  }

  /** @type {string[]} */
  const ids = [];
  for (const filename of filenames) {
    const raw = await readFile(path.join(piecesDir, filename), 'utf8');
    const match = FRONTMATTER_PATTERN.exec(raw);
    if (!match) {
      throw new SyncError(`Overlay ${filename} is missing YAML frontmatter.`, {
        code: 'OVERLAY_INVALID',
      });
    }
    const parsed = parseYaml(match[1] ?? '');
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new SyncError(`Overlay ${filename} frontmatter must be a YAML mapping.`, {
        code: 'OVERLAY_INVALID',
      });
    }
    const listingId = /** @type {{ etsyListingId?: unknown }} */ (parsed).etsyListingId;
    ids.push(toDigitId(listingId));

    const shareSaveUrl = /** @type {{ etsyShareSaveUrl?: unknown }} */ (parsed).etsyShareSaveUrl;
    if (shareSaveUrl != null && shareSaveUrl !== '') {
      const overlayListingId = toDigitId(listingId);
      const buyLinkError = overlayBuyUrlError(filename, overlayListingId, shareSaveUrl);
      if (buyLinkError) {
        throw new SyncError(buyLinkError, { code: 'BUY_LINK_INVALID' });
      }
    }
  }
  return ids;
}

/**
 * @param {string} snapshotPath
 * @returns {Promise<{ listingIds: string[], retiredIds: string[] }>}
 */
export async function readPreviousSnapshotIds(snapshotPath) {
  try {
    const raw = await readFile(snapshotPath, 'utf8');
    const parsed = JSON.parse(raw);
    const listingIds = Array.isArray(parsed?.listings)
      ? parsed.listings.map((listing) => toDigitId(listing.listing_id))
      : [];
    const retiredIds = Array.isArray(parsed?.retired_listing_ids)
      ? parsed.retired_listing_ids.map((id) => toDigitId(id))
      : [];
    return { listingIds, retiredIds };
  } catch (error) {
    if (isNotFoundError(error)) {
      return { listingIds: [], retiredIds: [] };
    }
    throw error;
  }
}

/**
 * @param {unknown} error
 * @returns {boolean}
 */
function isNotFoundError(error) {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
}

/**
 * @param {number} ms
 * @returns {Promise<void>}
 */
function defaultSleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/**
 * @param {Headers} headers
 * @returns {number | null}
 */
export function parseRetryAfterMs(headers) {
  const raw = headers.get('retry-after');
  if (raw == null || raw.trim() === '') {
    return null;
  }

  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.round(seconds * 1000);
  }

  const dateMs = Date.parse(raw);
  if (Number.isFinite(dateMs)) {
    return Math.max(0, dateMs - Date.now());
  }

  return null;
}

/**
 * Wait at least as long as Etsy's Retry-After and at least as long as the
 * exponential fallback. Retry-After: 0 still waits MIN_RETRY_BACKOFF_MS.
 * A Retry-After above MAX_RETRY_BACKOFF_MS is rejected by the caller.
 *
 * @param {number | null} retryAfterMs
 * @param {number} attempt
 * @returns {number}
 */
export function computeRetryDelayMs(retryAfterMs, attempt) {
  const fallback = Math.min(MAX_RETRY_BACKOFF_MS, MIN_RETRY_BACKOFF_MS * 2 ** attempt);
  const requested = retryAfterMs == null ? 0 : retryAfterMs;
  return Math.max(MIN_RETRY_BACKOFF_MS, fallback, requested);
}

/**
 * @param {object} budget
 * @param {number} budget.cap
 * @param {number} budget.used
 * @param {typeof fetch} fetchImpl
 * @returns {typeof fetch}
 */
/**
 * Empty budget values use the default of 500. Values outside 1..1000 are rejected.
 *
 * @param {number | undefined} optionValue
 * @param {string | undefined} envValue
 * @returns {number}
 */
export function resolveRequestBudget(optionValue, envValue) {
  if (optionValue != null) {
    if (!Number.isInteger(optionValue) || optionValue < 1 || optionValue > MAX_REQUEST_BUDGET) {
      throw new SyncError(
        `Request budget must be an integer from 1 to ${MAX_REQUEST_BUDGET}.`,
        { code: 'REQUEST_BUDGET' },
      );
    }
    return optionValue;
  }

  const raw = envValue?.trim() ?? '';
  if (raw === '') {
    return DEFAULT_REQUEST_BUDGET;
  }
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_REQUEST_BUDGET) {
    throw new SyncError(
      `ETSY_SYNC_REQUEST_BUDGET must be an integer from 1 to ${MAX_REQUEST_BUDGET}.`,
      { code: 'REQUEST_BUDGET' },
    );
  }
  return parsed;
}

export function createBudgetedFetch(budget, fetchImpl) {
  return async (input, init) => {
    if (budget.used >= budget.cap) {
      throw new SyncError(
        `Request budget of ${budget.cap} exhausted before ${safeUrl(String(input))}.`,
        { code: 'REQUEST_BUDGET' },
      );
    }
    budget.used += 1;
    return fetchImpl(input, init);
  };
}

/**
 * @param {object} options
 * @param {typeof fetch} options.fetchImpl
 * @param {string} options.url
 * @param {Record<string, string>} [options.headers]
 * @param {number} options.timeoutMs
 * @param {(ms: number) => Promise<void>} options.sleep
 * @param {number} [options.retryCap]
 * @param {RequestRedirect} [options.redirect]
 * @param {(message: string) => void} options.log
 * @returns {Promise<Response>}
 */
export async function requestWithRetry(options) {
  const retryCap = options.retryCap ?? RETRY_CAP;
  let attempt = 0;

  while (true) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs);

    let response;
    try {
      response = await options.fetchImpl(options.url, {
        method: 'GET',
        headers: options.headers,
        signal: controller.signal,
        redirect: options.redirect ?? 'error',
      });
    } catch (error) {
      clearTimeout(timer);
      if (error instanceof SyncError) {
        throw error;
      }
      if (isAbortError(error)) {
        throw new SyncError(`Request timed out: ${safeUrl(options.url)}`, {
          code: 'TIMEOUT',
        });
      }
      throw new SyncError(`Request failed: ${safeUrl(options.url)}`, {
        code: 'NETWORK',
      });
    } finally {
      clearTimeout(timer);
    }

    if (response.status !== 429) {
      return response;
    }

    if (attempt >= retryCap) {
      throw new SyncError(
        `Rate limited after ${retryCap} retries: ${safeUrl(options.url)}`,
        { code: 'RATE_LIMITED' },
      );
    }

    const retryAfterMs = parseRetryAfterMs(response.headers);
    if (retryAfterMs != null && retryAfterMs > MAX_RETRY_BACKOFF_MS) {
      throw new SyncError(
        `Retry-After of ${retryAfterMs} ms exceeds the ${MAX_RETRY_BACKOFF_MS} ms limit: ${safeUrl(options.url)}`,
        { code: 'RETRY_AFTER_TOO_LONG' },
      );
    }
    const backoffMs = computeRetryDelayMs(retryAfterMs, attempt);
    options.log(`HTTP 429; waiting ${backoffMs} ms before retry ${attempt + 1}/${retryCap}.`);
    await options.sleep(backoffMs);
    attempt += 1;
  }
}

/**
 * @param {unknown} error
 * @returns {boolean}
 */
function isAbortError(error) {
  return (
    (typeof error === 'object' &&
      error !== null &&
      'name' in error &&
      (error.name === 'AbortError' || error.name === 'TimeoutError')) ||
    (error instanceof Error && error.name === 'AbortError')
  );
}

/**
 * Strip query strings from URLs before logging.
 *
 * @param {string} url
 * @returns {string}
 */
function safeUrl(url) {
  try {
    const parsed = new URL(url);
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return 'request';
  }
}

/**
 * Build an Etsy API URL and keep commas in list parameters unencoded, matching
 * the live Phase 1 requests (`listing_ids=1,2` and `includes=Images,Videos`).
 *
 * @param {string} apiBase
 * @param {string} pathname
 * @param {Record<string, string>} query
 * @returns {string}
 */
export function buildEtsyUrl(apiBase, pathname, query = {}) {
  const url = new URL(`${apiBase}${pathname}`);
  const parts = [];
  for (const [key, value] of Object.entries(query)) {
    const encoded = encodeURIComponent(value).replaceAll('%2C', ',');
    parts.push(`${encodeURIComponent(key)}=${encoded}`);
  }
  url.search = parts.join('&');
  return url.toString();
}

/**
 * @param {object} client
 * @param {string} client.apiBase
 * @param {string} client.apiKeyHeader
 * @param {typeof fetch} client.fetchImpl
 * @param {number} client.timeoutMs
 * @param {(ms: number) => Promise<void>} client.sleep
 * @param {(message: string) => void} client.log
 * @param {string} pathname
 * @param {Record<string, string>} [query]
 */
async function etsyGet(client, pathname, query = {}) {
  const url = buildEtsyUrl(client.apiBase, pathname, query);

  const response = await requestWithRetry({
    fetchImpl: client.fetchImpl,
    url,
    headers: {
      Accept: 'application/json',
      'x-api-key': client.apiKeyHeader,
    },
    timeoutMs: client.timeoutMs,
    sleep: client.sleep,
    log: client.log,
  });

  return response;
}

/**
 * @param {Response} response
 * @param {string} label
 */
async function readJsonResponse(response, label) {
  if (response.status === 401 || response.status === 403) {
    throw new SyncError(`Etsy API authentication failed (${response.status}) during ${label}.`, {
      code: 'AUTH_ERROR',
    });
  }
  if (!response.ok) {
    throw new SyncError(`Etsy API ${label} failed with HTTP ${response.status}.`, {
      code: 'HTTP_ERROR',
    });
  }

  try {
    return await response.json();
  } catch {
    throw new SyncError(`Etsy API ${label} returned invalid JSON.`, {
      code: 'INVALID_JSON',
    });
  }
}

/**
 * @param {object} client
 * @param {string} shopId
 * @returns {Promise<string[]>}
 */
export async function discoverActiveListingIds(client, shopId) {
  /** @type {string[]} */
  const ids = [];
  let offset = 0;
  let total = Infinity;
  let pages = 0;
  const seenOffsets = new Set();

  while (offset < total) {
    pages += 1;
    if (pages > MAX_ACTIVE_PAGES) {
      throw new SyncError('Active listing discovery exceeded the pagination guard.', {
        code: 'INCOMPLETE_PAGE',
      });
    }
    if (seenOffsets.has(offset)) {
      throw new SyncError('Active listing discovery repeated an offset.', {
        code: 'INCOMPLETE_PAGE',
      });
    }
    seenOffsets.add(offset);

    const response = await etsyGet(client, `/shops/${shopId}/listings/active`, {
      limit: String(ACTIVE_PAGE_SIZE),
      offset: String(offset),
    });
    const payload = await readJsonResponse(response, 'active listing discovery');
    if (!payload || typeof payload !== 'object' || !Array.isArray(payload.results)) {
      throw new SyncError('Active listing discovery returned an incomplete page.', {
        code: 'INCOMPLETE_PAGE',
      });
    }

    if (typeof payload.count !== 'number' || !Number.isInteger(payload.count) || payload.count < 0) {
      throw new SyncError('Active listing discovery returned an invalid count.', {
        code: 'INCOMPLETE_PAGE',
      });
    }
    total = payload.count;

    for (const listing of payload.results) {
      ids.push(toDigitId(listing?.listing_id));
      if (listing?.shop_id != null && toDigitId(listing.shop_id) !== shopId) {
        throw new SyncError(
          `Discovered listing ${toDigitId(listing.listing_id)} belongs to shop ${toDigitId(listing.shop_id)}, expected ${shopId}.`,
          { code: 'SHOP_MISMATCH' },
        );
      }
    }

    // An empty page is not a successful end of discovery while `count` says
    // more results remain. Abort the scan so a hole cannot retire or hide
    // listings. The page budget above stops a stuck non-empty loop.
    if (payload.results.length === 0) {
      if ([...new Set(ids)].length < total) {
        throw new SyncError(
          'Active listing discovery returned an empty page while count says more results remain.',
          { code: 'INCOMPLETE_PAGE' },
        );
      }
      break;
    }
    offset += payload.results.length;
  }

  const unique = [...new Set(ids)];
  if (Number.isFinite(total) && unique.length < total) {
    throw new SyncError(
      `Active listing discovery collected ${unique.length} IDs but count is ${total}.`,
      { code: 'INCOMPLETE_PAGE' },
    );
  }

  return unique;
}

/**
 * @param {object} client
 * @param {string[]} listingIds
 * @returns {Promise<Map<string, Record<string, unknown>>>}
 */
export async function fetchListingsByIds(client, listingIds) {
  /** @type {Map<string, Record<string, unknown>>} */
  const found = new Map();

  for (let index = 0; index < listingIds.length; index += BATCH_SIZE) {
    const chunk = listingIds.slice(index, index + BATCH_SIZE);
    if (chunk.length === 0) {
      continue;
    }

    const response = await etsyGet(client, '/listings/batch', {
      listing_ids: chunk.join(','),
      includes: 'Images,Videos',
    });
    const payload = await readJsonResponse(response, 'batch listing lookup');
    if (!payload || typeof payload !== 'object' || !Array.isArray(payload.results)) {
      throw new SyncError('Batch listing lookup returned an incomplete page.', {
        code: 'FAILED_BATCH',
      });
    }

    for (const listing of payload.results) {
      const listingId = toDigitId(listing?.listing_id);
      if (found.has(listingId)) {
        throw new SyncError(`Duplicate listing ID ${listingId} in batch results.`, {
          code: 'VALIDATION_FAILED',
        });
      }
      found.set(listingId, listing);
    }
  }

  return found;
}

/**
 * @param {object} client
 * @param {string} listingId
 * @returns {Promise<{ status: 'found', listing: Record<string, unknown> } | { status: 'not_found' }>}
 */
export async function fetchListingById(client, listingId) {
  const response = await etsyGet(client, `/listings/${listingId}`, {
    includes: 'Images,Videos',
  });

  if (response.status === 404) {
    return { status: 'not_found' };
  }

  const payload = await readJsonResponse(response, `individual listing lookup ${listingId}`);
  if (!payload || typeof payload !== 'object' || payload.listing_id == null) {
    throw new SyncError(`Individual lookup for ${listingId} returned an incomplete listing.`, {
      code: 'INCOMPLETE_LOOKUP',
    });
  }

  return { status: 'found', listing: payload };
}

/**
 * Map a raw Etsy listing onto the snapshot listing shape, dropping unused API keys.
 *
 * @param {Record<string, unknown>} raw
 * @param {string} expectedShopId
 */
export function mapApiListing(raw, expectedShopId) {
  const listingId = toDigitId(raw.listing_id);
  const shopId = toDigitId(raw.shop_id);

  if (shopId !== expectedShopId) {
    throw new SyncError(
      `Listing ${listingId} belongs to shop ${shopId}, expected ${expectedShopId}.`,
      { code: 'SHOP_MISMATCH' },
    );
  }

  const state = typeof raw.state === 'string' ? raw.state : '';
  if (typeof raw.is_private !== 'boolean') {
    throw new SyncError(
      `Listing ${listingId} is missing a boolean is_private flag.`,
      { code: 'VALIDATION_FAILED' },
    );
  }
  if (raw.is_private === true) {
    return { kind: 'nonpublic', listingId, state: 'private' };
  }
  if (NONPUBLIC_STATES.has(state)) {
    return { kind: 'nonpublic', listingId, state };
  }
  if (!PUBLISHED_STATES.has(state)) {
    throw new SyncError(`Listing ${listingId} has unrecognized state ${state || '(missing)'}.`, {
      code: 'VALIDATION_FAILED',
    });
  }

  const images = Array.isArray(raw.images) ? raw.images.map(mapApiImage) : [];
  const videos = Array.isArray(raw.videos) ? raw.videos.map(mapApiVideo) : [];

  const mapped = {
    listing_id: listingId,
    shop_id: shopId,
    title: raw.title,
    description: raw.description ?? '',
    state,
    quantity: raw.quantity,
    price: mapApiPrice(raw.price),
    url: raw.url,
    images,
    videos,
    item_weight: raw.item_weight ?? null,
    item_weight_unit: raw.item_weight_unit ?? null,
    item_length: raw.item_length ?? null,
    item_width: raw.item_width ?? null,
    item_height: raw.item_height ?? null,
    item_dimensions_unit: raw.item_dimensions_unit ?? null,
    taxonomy_id: raw.taxonomy_id ?? null,
    shop_section_id: raw.shop_section_id == null ? null : toDigitId(raw.shop_section_id),
    tags: Array.isArray(raw.tags) ? raw.tags : [],
    readiness_state_id:
      raw.readiness_state_id == null ? null : toDigitId(raw.readiness_state_id),
    has_variations: Boolean(raw.has_variations),
    is_private: false,
  };

  const parsed = syncListingSchema.safeParse(mapped);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'listing'}: ${issue.message}`)
      .join('; ');
    throw new SyncError(`Listing ${listingId} failed validation: ${details}`, {
      code: 'VALIDATION_FAILED',
    });
  }

  return { kind: 'published', listing: parsed.data };
}

/**
 * @param {unknown} price
 */
function mapApiPrice(price) {
  if (price == null) {
    return null;
  }
  if (typeof price !== 'object') {
    return price;
  }
  const value = /** @type {{ amount?: unknown, divisor?: unknown, currency_code?: unknown }} */ (
    price
  );
  return {
    amount: value.amount,
    divisor: value.divisor,
    currency_code: value.currency_code,
  };
}

/**
 * @param {Record<string, unknown>} image
 */
function mapApiImage(image) {
  return {
    listing_image_id: toDigitId(image.listing_image_id),
    rank: image.rank,
    url_fullxfull: image.url_fullxfull,
    full_width: image.full_width ?? null,
    full_height: image.full_height ?? null,
    alt_text: image.alt_text ?? null,
    hex_code: image.hex_code ?? null,
  };
}

/**
 * @param {Record<string, unknown>} video
 */
function mapApiVideo(video) {
  return {
    video_id: toDigitId(video.video_id),
    video_url: video.video_url,
    thumbnail_url: video.thumbnail_url,
    width: video.width,
    height: video.height,
    video_state: video.video_state,
  };
}

/**
 * @param {string} url
 * @param {string} fallback
 */
function extensionFromUrl(url, fallback) {
  try {
    const pathname = new URL(url).pathname;
    const ext = path.extname(pathname).toLowerCase();
    if (ext && ext.length <= 5) {
      return ext;
    }
  } catch {
    // Fall through to the default extension.
  }
  return fallback;
}

/**
 * Download media bytes unchanged so original dimensions and ratios are preserved.
 *
 * @param {object} options
 * @param {typeof fetch} options.fetchImpl
 * @param {string} options.url
 * @param {string} options.destination
 * @param {number} options.timeoutMs
 * @param {(ms: number) => Promise<void>} options.sleep
 * @param {(message: string) => void} options.log
 */
async function downloadMediaFile(options) {
  let currentUrl = options.url;

  for (let hop = 0; hop <= MAX_MEDIA_REDIRECTS; hop += 1) {
    if (!isAllowedMediaUrl(currentUrl)) {
      throw new SyncError(
        `Media URL must be https on etsystatic.com without userinfo or a port: ${safeUrl(String(currentUrl))}`,
        { code: 'VALIDATION_FAILED' },
      );
    }

    const response = await requestWithRetry({
      fetchImpl: options.fetchImpl,
      url: currentUrl,
      timeoutMs: options.timeoutMs,
      sleep: options.sleep,
      log: options.log,
      redirect: 'manual',
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (location == null || location.trim() === '') {
        throw new SyncError('Media download redirect was missing a Location header.', {
          code: 'MEDIA_DOWNLOAD',
        });
      }
      currentUrl = new URL(location, currentUrl).toString();
      continue;
    }

    if (!response.ok) {
      throw new SyncError(`Media download failed with HTTP ${response.status}.`, {
        code: 'MEDIA_DOWNLOAD',
      });
    }

    const bytes = Buffer.from(await response.arrayBuffer());
    await mkdir(path.dirname(options.destination), { recursive: true });
    await writeFile(options.destination, bytes);
    return {
      etag: response.headers.get('etag'),
      sha256: hashBytes(bytes),
      byteSize: bytes.length,
    };
  }

  throw new SyncError('Media download exceeded the redirect limit.', {
    code: 'MEDIA_DOWNLOAD',
  });
}

/**
 * @param {Buffer} bytes
 * @returns {string}
 */
function hashBytes(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

/**
 * Reuse a previously downloaded file only when the URL, size and sha256 match
 * a regular file. Any mismatch falls back to a fresh download.
 *
 * @param {object} options
 * @param {{ url: string, localPath?: string, etag?: string, sha256?: string, byteSize?: number } | undefined} options.previous
 * @param {string} options.url
 * @param {string} [options.liveMediaDir]
 * @param {string} options.destination
 * @param {(message: string) => void} options.log
 * @returns {Promise<{ etag?: string, sha256: string, byteSize: number } | null>}
 */
async function reuseUnchangedMedia(options) {
  if (
    !options.previous ||
    options.previous.url !== options.url ||
    !options.liveMediaDir ||
    typeof options.previous.sha256 !== 'string' ||
    typeof options.previous.byteSize !== 'number'
  ) {
    return null;
  }
  const fileName = options.previous.localPath
    ? path.basename(options.previous.localPath)
    : path.basename(options.destination);
  const source = path.join(options.liveMediaDir, fileName);

  let info;
  try {
    info = await stat(source);
  } catch (error) {
    if (isNotFoundError(error)) {
      return null;
    }
    throw error;
  }

  if (!info.isFile()) {
    options.log(`Cached media ${fileName} is not a regular file; downloading it again.`);
    return null;
  }
  if (info.size !== options.previous.byteSize) {
    options.log(`Cached media ${fileName} size does not match the snapshot; downloading it again.`);
    return null;
  }

  const bytes = await readFile(source);
  const sha256 = hashBytes(bytes);
  if (sha256 !== options.previous.sha256) {
    options.log(`Cached media ${fileName} hash does not match the snapshot; downloading it again.`);
    return null;
  }

  await mkdir(path.dirname(options.destination), { recursive: true });
  await copyFile(source, options.destination);
  options.log(`Reused unchanged media ${fileName}.`);
  return { etag: options.previous.etag, sha256, byteSize: info.size };
}

/**
 * @param {string} snapshotPath
 * @returns {Promise<Map<string, { url: string, localPath?: string, etag?: string, sha256?: string, byteSize?: number }>>}
 */
async function readPreviousMediaIndex(snapshotPath) {
  /** @type {Map<string, { url: string, localPath?: string, etag?: string, sha256?: string, byteSize?: number }>} */
  const index = new Map();
  if (!existsSync(snapshotPath)) {
    return index;
  }
  const parsed = JSON.parse(await readFile(snapshotPath, 'utf8'));
  for (const listing of parsed?.listings ?? []) {
    for (const image of listing.images ?? []) {
      if (image?.listing_image_id && image?.url_fullxfull) {
        index.set(`image:${image.listing_image_id}`, {
          url: image.url_fullxfull,
          localPath: image.local_path,
          etag: image.etag,
          sha256: image.sha256,
          byteSize: image.byte_size,
        });
      }
    }
    for (const video of listing.videos ?? []) {
      if (video?.video_id && video?.video_url) {
        index.set(`video:${video.video_id}`, {
          url: video.video_url,
          localPath: video.local_path,
          etag: video.etag,
          sha256: video.sha256,
          byteSize: video.byte_size,
        });
      }
      if (video?.video_id && video?.thumbnail_url) {
        index.set(`poster:${video.video_id}`, {
          url: video.thumbnail_url,
          localPath: video.local_poster_path,
          etag: video.poster_etag,
          sha256: video.poster_sha256,
          byteSize: video.poster_byte_size,
        });
      }
    }
  }
  return index;
}

/**
 * @param {z.infer<typeof syncListingSchema>[]} listings
 * @param {object} options
 * @param {string} options.mediaRoot
 * @param {string} options.relativeMediaRoot
 * @param {typeof fetch} options.fetchImpl
 * @param {number} options.timeoutMs
 * @param {(ms: number) => Promise<void>} options.sleep
 * @param {(message: string) => void} options.log
 * @param {boolean} options.dryRun
 * @param {string} [options.liveMediaDir]
 * @param {Map<string, { url: string, localPath?: string, etag?: string, sha256?: string, byteSize?: number }>} [options.previousMedia]
 */
async function downloadListingMedia(listings, options) {
  for (const listing of listings) {
    for (const image of listing.images) {
      const ext = extensionFromUrl(image.url_fullxfull, '.jpg');
      const relativePath = path.posix.join(options.relativeMediaRoot, `${image.listing_image_id}${ext}`);
      image.local_path = relativePath;
      if (!options.dryRun) {
        const reused = await reuseUnchangedMedia({
          previous: options.previousMedia?.get(`image:${image.listing_image_id}`),
          url: image.url_fullxfull,
          liveMediaDir: options.liveMediaDir,
          destination: path.join(options.mediaRoot, `${image.listing_image_id}${ext}`),
          log: options.log,
        });
        if (reused) {
          if (reused.etag) {
            image.etag = reused.etag;
          }
          image.sha256 = reused.sha256;
          image.byte_size = reused.byteSize;
          continue;
        }
        const downloaded = await downloadMediaFile({
          fetchImpl: options.fetchImpl,
          url: image.url_fullxfull,
          destination: path.join(options.mediaRoot, `${image.listing_image_id}${ext}`),
          timeoutMs: options.timeoutMs,
          sleep: options.sleep,
          log: options.log,
        });
        if (downloaded?.etag) {
          image.etag = downloaded.etag;
        }
        if (downloaded) {
          image.sha256 = downloaded.sha256;
          image.byte_size = downloaded.byteSize;
        }
      }
    }

    for (const video of listing.videos ?? []) {
      if (video.video_state !== 'active') {
        continue;
      }
      const videoExt = extensionFromUrl(video.video_url, '.mp4');
      const posterExt = extensionFromUrl(video.thumbnail_url, '.jpg');
      video.local_path = path.posix.join(options.relativeMediaRoot, `${video.video_id}${videoExt}`);
      video.local_poster_path = path.posix.join(
        options.relativeMediaRoot,
        `${video.video_id}-poster${posterExt}`,
      );
      if (!options.dryRun) {
        const reusedVideo = await reuseUnchangedMedia({
          previous: options.previousMedia?.get(`video:${video.video_id}`),
          url: video.video_url,
          liveMediaDir: options.liveMediaDir,
          destination: path.join(options.mediaRoot, `${video.video_id}${videoExt}`),
          log: options.log,
        });
        if (reusedVideo?.etag) {
          video.etag = reusedVideo.etag;
        }
        if (reusedVideo) {
          video.sha256 = reusedVideo.sha256;
          video.byte_size = reusedVideo.byteSize;
        }
        const reusedPoster = await reuseUnchangedMedia({
          previous: options.previousMedia?.get(`poster:${video.video_id}`),
          url: video.thumbnail_url,
          liveMediaDir: options.liveMediaDir,
          destination: path.join(options.mediaRoot, `${video.video_id}-poster${posterExt}`),
          log: options.log,
        });
        if (reusedPoster?.etag) {
          video.poster_etag = reusedPoster.etag;
        }
        if (reusedPoster) {
          video.poster_sha256 = reusedPoster.sha256;
          video.poster_byte_size = reusedPoster.byteSize;
        }
        if (!reusedVideo) {
          const downloadedVideo = await downloadMediaFile({
            fetchImpl: options.fetchImpl,
            url: video.video_url,
            destination: path.join(options.mediaRoot, `${video.video_id}${videoExt}`),
            timeoutMs: options.timeoutMs,
            sleep: options.sleep,
            log: options.log,
          });
          if (downloadedVideo?.etag) {
            video.etag = downloadedVideo.etag;
          }
          if (downloadedVideo) {
            video.sha256 = downloadedVideo.sha256;
            video.byte_size = downloadedVideo.byteSize;
          }
        }
        if (!reusedPoster) {
          const downloadedPoster = await downloadMediaFile({
            fetchImpl: options.fetchImpl,
            url: video.thumbnail_url,
            destination: path.join(options.mediaRoot, `${video.video_id}-poster${posterExt}`),
            timeoutMs: options.timeoutMs,
            sleep: options.sleep,
            log: options.log,
          });
          if (downloadedPoster?.etag) {
            video.poster_etag = downloadedPoster.etag;
          }
          if (downloadedPoster) {
            video.poster_sha256 = downloadedPoster.sha256;
            video.poster_byte_size = downloadedPoster.byteSize;
          }
        }
      }
    }
  }
}

/**
 * @param {z.infer<typeof syncListingSchema>[]} listings
 * @param {Set<string>} overlayIds
 */
export function buildSyncReport(listings, overlayIds, extras = {}) {
  const listingIds = new Set(listings.map((listing) => listing.listing_id));
  const newListingsWithoutOverlays = listings
    .filter((listing) => !overlayIds.has(listing.listing_id))
    .map((listing) => listing.listing_id);
  const listingsMissingAltText = listings
    .filter((listing) =>
      listing.images.some((image) => image.alt_text == null || image.alt_text.trim() === ''),
    )
    .map((listing) => listing.listing_id);
  const unexpectedRatios = [];

  for (const listing of listings) {
    for (const image of listing.images) {
      if (image.full_width && image.full_height) {
        const ratio = image.full_width / image.full_height;
        if (Math.abs(ratio - MEDIA_ASPECT) > RATIO_TOLERANCE) {
          unexpectedRatios.push({
            listing_id: listing.listing_id,
            listing_image_id: image.listing_image_id,
            width: image.full_width,
            height: image.full_height,
          });
        }
      }
    }
  }

  const overlayIdsMissingFromSnapshot = [...overlayIds].filter((id) => !listingIds.has(id));

  return {
    newListingsWithoutOverlays,
    listingsMissingAltText,
    unexpectedRatios,
    overlayIdsMissingFromSnapshot,
    hiddenPrivateListingIds: extras.hiddenPrivateListingIds ?? [],
    returnedRetiredNonpublic: extras.returnedRetiredNonpublic ?? [],
  };
}

/**
 * @param {ReturnType<typeof buildSyncReport>} report
 * @param {(message: string) => void} log
 */
export function printSyncReport(report, log) {
  log('New listings without overlays:');
  if (report.newListingsWithoutOverlays.length === 0) {
    log('- none');
  } else {
    for (const id of report.newListingsWithoutOverlays) {
      log(`- ${id}`);
    }
  }

  log('Listings missing alt text:');
  if (report.listingsMissingAltText.length === 0) {
    log('- none');
  } else {
    for (const id of report.listingsMissingAltText) {
      log(`- ${id}`);
    }
  }

  if (report.unexpectedRatios.length > 0) {
    log('Images whose ratio differs from 3:2:');
    for (const image of report.unexpectedRatios) {
      log(
        `- listing ${image.listing_id} image ${image.listing_image_id} (${image.width}x${image.height})`,
      );
    }
  }

  log('Hidden private listings:');
  if (report.hiddenPrivateListingIds.length === 0) {
    log('- none');
  } else {
    for (const id of report.hiddenPrivateListingIds) {
      log(`- ${id}`);
    }
  }

  log('Previously retired listings that returned in a nonpublic state:');
  if (report.returnedRetiredNonpublic.length === 0) {
    log('- none');
  } else {
    for (const entry of report.returnedRetiredNonpublic) {
      log(`- ${entry.listing_id} (${entry.state})`);
    }
  }
}

/**
 * @param {string} snapshotPath
 * @returns {string}
 */
function swapJournalPath(snapshotPath) {
  return path.join(path.dirname(snapshotPath), SWAP_JOURNAL_NAME);
}

/**
 * @param {string} journalPath
 * @param {Record<string, unknown>} state
 */
async function writeSwapJournal(journalPath, state) {
  await mkdir(path.dirname(journalPath), { recursive: true });
  const tempPath = `${journalPath}.tmp`;
  const handle = await open(tempPath, 'w');
  try {
    await handle.writeFile(`${JSON.stringify(state)}\n`, 'utf8');
    await handle.sync();
  } finally {
    await handle.close();
  }
  await rename(tempPath, journalPath);
}

/**
 * @param {string} journalPath
 * @returns {Promise<Record<string, unknown> | null>}
 */
async function readSwapJournal(journalPath) {
  let raw;
  try {
    raw = await readFile(journalPath, 'utf8');
  } catch (error) {
    if (isNotFoundError(error)) {
      return null;
    }
    throw error;
  }

  try {
    const parsed = JSON.parse(raw);
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('journal is not an object');
    }
    return parsed;
  } catch {
    throw new SyncError(
      `Swap journal ${journalPath} is unreadable. Run npm run sync:etsy -- --recover to inspect backups and staging and restore the previous catalog.`,
      { code: 'JOURNAL_CORRUPT' },
    );
  }
}

/**
 * Restore an interrupted snapshot/media swap. Backups are deleted only after
 * the live snapshot is present and readable.
 *
 * @param {object} paths
 * @param {string} paths.snapshotPath
 * @param {string} paths.mediaDir
 * @param {string} paths.stagingDir
 */
export async function recoverInterruptedSwap(paths) {
  const snapshotBackup = `${paths.snapshotPath}.bak`;
  const mediaBackup = `${paths.mediaDir}.bak`;
  const journalPath = swapJournalPath(paths.snapshotPath);

  const journal = await readSwapJournal(journalPath);

  const liveSnapshot = existsSync(paths.snapshotPath);
  const liveMedia = existsSync(paths.mediaDir);
  const bakSnapshot = existsSync(snapshotBackup);
  const bakMedia = existsSync(mediaBackup);

  if (journal?.state === 'complete' && liveSnapshot) {
    validateSyncSnapshot(JSON.parse(await readFile(paths.snapshotPath, 'utf8')));
    await rm(snapshotBackup, { force: true });
    await rm(mediaBackup, { recursive: true, force: true });
    await rm(journalPath, { force: true });
    return;
  }

  const interrupted =
    journal != null ||
    ((bakSnapshot || bakMedia) && (!liveSnapshot || (bakMedia && !liveMedia)));

  if (!interrupted) {
    if (liveSnapshot && (bakSnapshot || bakMedia)) {
      validateSyncSnapshot(JSON.parse(await readFile(paths.snapshotPath, 'utf8')));
      await rm(snapshotBackup, { force: true });
      await rm(mediaBackup, { recursive: true, force: true });
    }
    return;
  }

  if (bakSnapshot) {
    if (existsSync(paths.snapshotPath)) {
      await rm(paths.snapshotPath, { force: true });
    }
    await rename(snapshotBackup, paths.snapshotPath);
  }

  if (bakMedia) {
    if (existsSync(paths.mediaDir)) {
      await rm(paths.mediaDir, { recursive: true, force: true });
    }
    await rename(mediaBackup, paths.mediaDir);
  } else if (journal?.mediaInstalled === true && journal?.hadMedia !== true && existsSync(paths.mediaDir)) {
    await rm(paths.mediaDir, { recursive: true, force: true });
  }

  await rm(journalPath, { force: true });
  await rm(`${journalPath}.tmp`, { force: true });
}

/**
 * Inspect backups, staging and the swap journal, then restore the previous
 * catalog when a swap was interrupted. Safe to run after a corrupt journal.
 *
 * @param {object} options
 * @param {string} options.repoRoot
 * @param {(message: string) => void} [options.log]
 * @param {boolean} [options.dryRun]
 */
export async function recoverCatalog(options) {
  const snapshotPath = path.join(options.repoRoot, 'data/etsy/snapshot.json');
  const mediaDir = path.join(options.repoRoot, 'data/media');
  const stagingDir = path.join(options.repoRoot, 'data/etsy/.staging');
  const journalPath = swapJournalPath(snapshotPath);
  const log = options.log ?? ((message) => console.log(message));

  log('Recovery inspection:');
  log(`- live snapshot: ${existsSync(snapshotPath) ? 'present' : 'missing'}`);
  log(`- snapshot backup: ${existsSync(`${snapshotPath}.bak`) ? 'present' : 'missing'}`);
  log(`- live media: ${existsSync(mediaDir) ? 'present' : 'missing'}`);
  log(`- media backup: ${existsSync(`${mediaDir}.bak`) ? 'present' : 'missing'}`);
  log(`- staging: ${existsSync(stagingDir) ? 'present' : 'missing'}`);

  let journalCorrupt = false;
  try {
    const journal = await readSwapJournal(journalPath);
    log(`- swap journal: ${journal ? String(journal.state ?? 'present') : 'missing'}`);
  } catch (error) {
    if (error instanceof SyncError && error.code === 'JOURNAL_CORRUPT') {
      journalCorrupt = true;
      log('- swap journal: unreadable');
    } else {
      throw error;
    }
  }

  if (options.dryRun) {
    log('Dry run: recovery inspection only; no files were changed.');
    return {
      snapshotPresent: existsSync(snapshotPath),
      mediaPresent: existsSync(mediaDir),
    };
  }

  if (journalCorrupt) {
    if (existsSync(`${snapshotPath}.bak`)) {
      if (existsSync(snapshotPath)) {
        await rm(snapshotPath, { force: true });
      }
      await rename(`${snapshotPath}.bak`, snapshotPath);
    }
    if (existsSync(`${mediaDir}.bak`)) {
      if (existsSync(mediaDir)) {
        await rm(mediaDir, { recursive: true, force: true });
      }
      await rename(`${mediaDir}.bak`, mediaDir);
    }
    await rm(journalPath, { force: true });
    await rm(`${journalPath}.tmp`, { force: true });
    log('Removed the unreadable swap journal and restored backups when they were present.');
    log('Recovery complete.');
    return {
      snapshotPresent: existsSync(snapshotPath),
      mediaPresent: existsSync(mediaDir),
    };
  }

  await recoverInterruptedSwap({ snapshotPath, mediaDir, stagingDir });
  log('Recovery complete.');
  return {
    snapshotPresent: existsSync(snapshotPath),
    mediaPresent: existsSync(mediaDir),
  };
}

/**
 * A missing snapshot is an empty catalog only for a clean first run.
 * Backups, leftover staging, a swap journal, or overlays mean the previous
 * catalog may have been interrupted; abort unless `--bootstrap` is set.
 *
 * @param {object} options
 * @param {string} options.snapshotPath
 * @param {string} options.mediaDir
 * @param {string} options.stagingDir
 * @param {string[]} options.overlayIds
 * @param {boolean} options.bootstrap
 */
export async function assertPreviousCatalogAvailable(options) {
  if (existsSync(options.snapshotPath)) {
    return;
  }

  const signs = [];
  if (existsSync(`${options.snapshotPath}.bak`)) {
    signs.push('snapshot backup');
  }
  if (existsSync(`${options.mediaDir}.bak`)) {
    signs.push('media backup');
  }
  if (existsSync(options.stagingDir)) {
    signs.push('staging directory');
  }
  if (existsSync(swapJournalPath(options.snapshotPath))) {
    signs.push('swap journal');
  }
  if (options.overlayIds.length > 0) {
    signs.push('overlays');
  }
  if (existsSync(options.mediaDir)) {
    signs.push('media directory');
  }

  if (signs.length > 0 && !options.bootstrap) {
    throw new SyncError(
      `Previous snapshot is missing (${signs.join(', ')}). Refusing to treat this as an empty catalog.`,
      { code: 'MISSING_SNAPSHOT' },
    );
  }
}

/**
 * @param {string} stagingDir
 * @param {string} snapshotPath
 * @param {string} mediaDir
 * @param {string} stagedMediaDir
 * @param {object} [hooks]
 * @param {typeof rename} [hooks.renameImpl]
 * @param {(step: string) => void | Promise<void>} [hooks.onSwapStep]
 */
async function promoteStaging(stagingDir, snapshotPath, mediaDir, stagedMediaDir, hooks = {}) {
  await mkdir(path.dirname(snapshotPath), { recursive: true });
  await mkdir(path.dirname(mediaDir), { recursive: true });

  const renameImpl = hooks.renameImpl ?? rename;
  const stagedSnapshot = path.join(stagingDir, 'snapshot.json');
  const snapshotBackup = `${snapshotPath}.bak`;
  const mediaBackup = `${mediaDir}.bak`;
  const journalPath = swapJournalPath(snapshotPath);
  const hadSnapshot = existsSync(snapshotPath);
  const hadMedia = existsSync(mediaDir);

  if (existsSync(snapshotBackup) || existsSync(mediaBackup)) {
    throw new SyncError('Refusing to swap while backup files from an interrupted sync remain.', {
      code: 'SWAP_INCOMPLETE',
    });
  }

  const completed = {
    snapshotBackedUp: false,
    mediaBackedUp: false,
    mediaInstalled: false,
    snapshotInstalled: false,
  };

  await writeSwapJournal(journalPath, {
    state: 'started',
    hadSnapshot,
    hadMedia,
    ...completed,
  });

  try {
    if (hadSnapshot) {
      await renameImpl(snapshotPath, snapshotBackup);
      completed.snapshotBackedUp = true;
      await writeSwapJournal(journalPath, { state: 'snapshot_backed_up', hadSnapshot, hadMedia, ...completed });
      await hooks.onSwapStep?.('snapshot-backup');
    }
    if (hadMedia) {
      await renameImpl(mediaDir, mediaBackup);
      completed.mediaBackedUp = true;
      await writeSwapJournal(journalPath, { state: 'media_backed_up', hadSnapshot, hadMedia, ...completed });
      await hooks.onSwapStep?.('media-backup');
    }

    await renameImpl(stagedMediaDir, mediaDir);
    completed.mediaInstalled = true;
    await writeSwapJournal(journalPath, { state: 'media_installed', hadSnapshot, hadMedia, ...completed });
    await hooks.onSwapStep?.('media-install');

    await renameImpl(stagedSnapshot, snapshotPath);
    completed.snapshotInstalled = true;
    await writeSwapJournal(journalPath, {
      state: 'snapshot_installed',
      hadSnapshot,
      hadMedia,
      ...completed,
    });
    await hooks.onSwapStep?.('snapshot-install');

    validateSyncSnapshot(JSON.parse(await readFile(snapshotPath, 'utf8')));
    await writeSwapJournal(journalPath, { state: 'complete', hadSnapshot, hadMedia, ...completed });
  } catch (error) {
    if (error instanceof Error && error.name === 'InterruptedSwapError') {
      throw error;
    }

    try {
      if (completed.snapshotInstalled && existsSync(snapshotPath)) {
        await rm(snapshotPath, { force: true });
      }
      if (completed.mediaInstalled && existsSync(mediaDir)) {
        await rm(mediaDir, { recursive: true, force: true });
      }
      if (completed.mediaBackedUp && existsSync(mediaBackup)) {
        await rename(mediaBackup, mediaDir);
      }
      if (completed.snapshotBackedUp && existsSync(snapshotBackup)) {
        await rename(snapshotBackup, snapshotPath);
      }
      await rm(journalPath, { force: true });
    } catch {
      // Keep the original promote error; restore is best-effort.
    }
    throw error;
  }

  await rm(snapshotBackup, { force: true });
  await rm(mediaBackup, { recursive: true, force: true });
  await rm(journalPath, { force: true });
}

/**
 * @typedef {object} RunSyncOptions
 * @property {string} [repoRoot]
 * @property {boolean} [dryRun]
 * @property {NodeJS.ProcessEnv} [env]
 * @property {typeof fetch} [fetchImpl]
 * @property {(ms: number) => Promise<void>} [sleep]
 * @property {() => Date} [now]
 * @property {(message: string) => void} [log]
 * @property {(message: string) => void} [error]
 * @property {number} [timeoutMs]
 * @property {string} [apiBase]
 * @property {boolean} [bootstrap]
 * @property {number} [requestBudget]
 * @property {typeof rename} [renameImpl]
 * @property {(step: string) => void | Promise<void>} [onSwapStep]
 */

/**
 * Run a complete catalog scan. Writes the snapshot only after every step succeeds.
 *
 * @param {RunSyncOptions} [options]
 */
export async function runSync(options = {}) {
  const repoRoot = options.repoRoot ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const dryRun = Boolean(options.dryRun);
  const env = options.env ?? process.env;
  const fetchImpl = options.fetchImpl ?? fetch;
  const sleep = options.sleep ?? defaultSleep;
  const now = options.now ?? (() => new Date());
  const log = options.log ?? ((message) => console.log(message));
  const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const apiBase = options.apiBase ?? ETSY_API_BASE;
  const startedAt = now();

  const credentials = readCredentials(env);
  const snapshotPath = path.join(repoRoot, 'data/etsy/snapshot.json');
  const mediaDir = path.join(repoRoot, 'data/media');
  const stagingDir = path.join(repoRoot, 'data/etsy/.staging');
  const stagedMediaDir = path.join(stagingDir, 'media');

  const budgetCap = resolveRequestBudget(options.requestBudget, env.ETSY_SYNC_REQUEST_BUDGET);
  const budget = { cap: budgetCap, used: 0 };
  const budgetedFetch = createBudgetedFetch(budget, fetchImpl);

  const client = {
    apiBase,
    apiKeyHeader: `${credentials.keystring}:${credentials.sharedSecret}`,
    fetchImpl: budgetedFetch,
    timeoutMs,
    sleep,
    log,
  };

  if (dryRun) {
    log('Dry run: recovery, staging cleanup and snapshot writes are skipped.');
    if (existsSync(swapJournalPath(snapshotPath))) {
      try {
        await readSwapJournal(swapJournalPath(snapshotPath));
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        log(message);
      }
    }
  } else {
    await recoverInterruptedSwap({ snapshotPath, mediaDir, stagingDir });
  }

  const overlayIds = await readOverlayListingIds(repoRoot);
  await assertPreviousCatalogAvailable({
    snapshotPath,
    mediaDir,
    stagingDir,
    overlayIds,
    bootstrap: Boolean(options.bootstrap),
  });

  if (!dryRun) {
    await rm(stagingDir, { recursive: true, force: true });
    await mkdir(stagedMediaDir, { recursive: true });
  }

  try {
    const discoveredIds = await discoverActiveListingIds(client, credentials.shopId);
    const previous = await readPreviousSnapshotIds(snapshotPath);
    const previouslyPublished = new Set(previous.listingIds);

    // MC-02: shop discovery is incomplete, so overlay, archive and previously
    // published IDs are always fetched by ID. Missing from discovery is not a
    // state change.
    const requestedIds = [
      ...new Set([
        ...discoveredIds,
        ...overlayIds,
        ...previous.listingIds,
        ...previous.retiredIds,
      ]),
    ];

    log(
      `Fetching ${requestedIds.length} listing IDs (discovered ${discoveredIds.length}, overlays ${overlayIds.length}).`,
    );

    const batchResults = await fetchListingsByIds(client, requestedIds);
    /** @type {Map<string, Record<string, unknown>>} */
    const resolved = new Map(batchResults);
    /** @type {string[]} */
    const retiredIds = [];

    for (const listingId of requestedIds) {
      if (resolved.has(listingId)) {
        continue;
      }

      const lookup = await fetchListingById(client, listingId);
      if (lookup.status === 'not_found') {
        if (previouslyPublished.has(listingId) || previous.retiredIds.includes(listingId)) {
          retiredIds.push(listingId);
          continue;
        }
        throw new SyncError(
          `Listing ${listingId} was not returned by batch lookup and individual lookup returned 404.`,
          { code: 'UNVERIFIED_ID' },
        );
      }
      resolved.set(listingId, lookup.listing);
    }

    /** @type {z.infer<typeof syncListingSchema>[]} */
    const listings = [];
    /** @type {string[]} */
    const hiddenPrivateListingIds = [];
    /** @type {{ listing_id: string, state: string }[]} */
    const returnedRetiredNonpublic = [];
    const previouslyRetired = new Set(previous.retiredIds);

    for (const listingId of requestedIds) {
      const raw = resolved.get(listingId);
      if (!raw) {
        continue;
      }

      const mapped = mapApiListing(raw, credentials.shopId);
      if (mapped.kind === 'nonpublic') {
        if (mapped.state === 'private') {
          hiddenPrivateListingIds.push(listingId);
        }

        // ADR 0003 is silent on a retired ID that returns as inactive or
        // otherwise nonpublic. Keep it out of the live catalog, keep it
        // retired, and report it. A restored active/sold_out listing is
        // published again below.
        if (previouslyRetired.has(listingId)) {
          retiredIds.push(listingId);
          returnedRetiredNonpublic.push({ listing_id: listingId, state: mapped.state });
          continue;
        }

        if (previouslyPublished.has(listingId)) {
          retiredIds.push(listingId);
          continue;
        }

        if (overlayIds.includes(listingId) && mapped.state !== 'private') {
          throw new SyncError(
            `Overlay listing ${listingId} is in nonpublic state ${mapped.state}.`,
            { code: 'UNVERIFIED_ID' },
          );
        }
        continue;
      }

      listings.push(mapped.listing);
    }

    listings.sort((left, right) => left.listing_id.localeCompare(right.listing_id, 'en'));
    retiredIds.sort((left, right) => left.localeCompare(right, 'en'));

    await downloadListingMedia(listings, {
      mediaRoot: stagedMediaDir,
      relativeMediaRoot: 'data/media',
      fetchImpl: budgetedFetch,
      timeoutMs,
      sleep,
      log,
      dryRun,
      liveMediaDir: mediaDir,
      previousMedia: await readPreviousMediaIndex(snapshotPath),
    });

    const snapshot = validateSyncSnapshot({
      shop_id: credentials.shopId,
      generated_at: startedAt.toISOString(),
      listings,
      retired_listing_ids: [...new Set(retiredIds)],
    });

    hiddenPrivateListingIds.sort((left, right) => left.localeCompare(right, 'en'));
    returnedRetiredNonpublic.sort((left, right) => left.listing_id.localeCompare(right.listing_id, 'en'));

    const report = buildSyncReport(snapshot.listings, new Set(overlayIds), {
      hiddenPrivateListingIds: [...new Set(hiddenPrivateListingIds)],
      returnedRetiredNonpublic,
    });
    printSyncReport(report, log);

    if (dryRun) {
      log('Dry run complete; no snapshot or media files were written.');
      return { snapshot, report, wrote: false };
    }

    await writeFile(
      path.join(stagingDir, 'snapshot.json'),
      `${JSON.stringify(snapshot, null, 2)}\n`,
      'utf8',
    );
    await promoteStaging(stagingDir, snapshotPath, mediaDir, stagedMediaDir, {
      renameImpl: options.renameImpl,
      onSwapStep: options.onSwapStep,
    });
    await rm(stagingDir, { recursive: true, force: true });
    log(`Wrote snapshot for ${snapshot.listings.length} listings.`);
    return { snapshot, report, wrote: true };
  } catch (error) {
    if (!dryRun && !(error instanceof Error && error.name === 'InterruptedSwapError')) {
      await rm(stagingDir, { recursive: true, force: true });
    }
    throw error;
  }
}

/**
 * @param {string[]} argv
 */
export function parseArgs(argv) {
  return {
    dryRun: argv.includes('--dry-run'),
    bootstrap: argv.includes('--bootstrap'),
    recover: argv.includes('--recover'),
  };
}

async function main() {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  loadEnvFile(path.join(repoRoot, '.env'));
  const { dryRun, bootstrap, recover } = parseArgs(process.argv.slice(2));

  try {
    if (recover) {
      await recoverCatalog({ repoRoot, dryRun });
      return;
    }
    await runSync({ repoRoot, dryRun, bootstrap });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(message);
    process.exitCode = error instanceof SyncError ? error.exitCode : 1;
  }
}

const invokedDirectly =
  process.argv[1] != null && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (invokedDirectly) {
  await main();
}
