/** Karaft Art Share & Save host. Production Etsy links stay on this host (ADR 0006). */
export const KARAFT_ETSY_HOST = 'karaftart.etsy.com';

/**
 * Canonical listing buy URL: lowercase https host, `/listing/<id>/<slug>`,
 * no trailing slash. Matches `tests/built/external-links.test.ts`, which is
 * stricter than the T-026 scanner's optional trailing slash.
 */
export const CANONICAL_LISTING_PATH_PATTERN =
  /^\/listing\/(\d+)\/([A-Za-z0-9._~-]+)$/;

const CANONICAL_LISTING_URL_PATTERN =
  /^https:\/\/karaftart\.etsy\.com\/listing\/(\d+)\/([A-Za-z0-9._~-]+)$/;

const RAW_ABSOLUTE_URL_PATTERN =
  /^([A-Za-z][A-Za-z0-9+.-]*):\/\/([^/?#]*)(\/[^?#]*)?/;

interface RawAbsoluteUrl {
  scheme: string;
  authority: string;
  pathname: string;
}

function parseRawAbsoluteUrl(value: string): RawAbsoluteUrl | null {
  const match = RAW_ABSOLUTE_URL_PATTERN.exec(value);
  if (!match?.[1] || match[2] === undefined) {
    return null;
  }
  return {
    scheme: match[1],
    authority: match[2],
    pathname: match[3] ?? '/',
  };
}

function authorityHasUserinfoOrPort(authority: string): boolean {
  return authority.includes('@') || authority.includes(':');
}

function isDotSegment(segment: string): boolean {
  return segment === '.' || segment === '..';
}

function canonicalListingParts(
  pathname: string,
): { listingId: string; slug: string } | null {
  const match = CANONICAL_LISTING_PATH_PATTERN.exec(pathname);
  const listingId = match?.[1];
  const slug = match?.[2];
  if (!listingId || !slug || isDotSegment(slug)) {
    return null;
  }
  return { listingId, slug };
}

function listingIdFromRawPath(pathname: string): string | null {
  const match = /^\/listing\/(\d+)(?:\/|$)/.exec(pathname);
  return match?.[1] ?? null;
}

/**
 * True when `value` is already the canonical listing buy URL:
 * `https://karaftart.etsy.com/listing/<id>/<slug>` with no trailing slash,
 * encoding, extra segments, query, fragment, userinfo or port.
 */
export function isKaraftCanonicalListingUrl(value: string): boolean {
  if (value !== value.trim() || value.length === 0) {
    return false;
  }
  const match = CANONICAL_LISTING_URL_PATTERN.exec(value);
  const slug = match?.[2];
  return Boolean(slug && !isDotSegment(slug));
}

export function isKaraftShareSaveUrl(value: unknown): boolean {
  if (typeof value !== 'string' || value !== value.trim() || value.length === 0) {
    return false;
  }
  const raw = parseRawAbsoluteUrl(value);
  if (!raw) {
    return false;
  }
  if (raw.scheme !== 'https' || raw.authority !== KARAFT_ETSY_HOST) {
    return false;
  }
  if (authorityHasUserinfoOrPort(raw.authority)) {
    return false;
  }
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      url.hostname === KARAFT_ETSY_HOST &&
      url.username === '' &&
      url.password === '' &&
      url.port === ''
    );
  } catch {
    return false;
  }
}

/**
 * Overlay buy URLs must be a clean Share & Save listing link: https on
 * karaftart.etsy.com, a `/listing/<id>/<slug>` path, and no query, fragment,
 * userinfo, port, encoding, extra segments or trailing slash.
 */
export function isKaraftOverlayBuyUrl(value: string): boolean {
  return isKaraftCanonicalListingUrl(value);
}

function fallbackListingPath(pathname: string): string | null {
  if (pathname.includes('%') || pathname.includes('\\')) {
    return null;
  }
  const segments = pathname.split('/');
  if (segments.some((segment) => isDotSegment(segment))) {
    return null;
  }
  const withoutTrailingSlash =
    pathname.length > 1 && pathname.endsWith('/')
      ? pathname.slice(0, -1)
      : pathname;
  return canonicalListingParts(withoutTrailingSlash) ? withoutTrailingSlash : null;
}

/**
 * Keep only the https Share & Save origin and a canonical listing path.
 * Query strings and fragments are dropped so buy links cannot carry tracking
 * or affiliate parameters (C-08). A single trailing slash on the listing path
 * is stripped; any other non-canonical path is rejected.
 */
export function canonicalizeShareSaveUrl(value: string): string {
  const raw = parseRawAbsoluteUrl(value);
  if (!raw) {
    throw new Error(`Share & Save URL is not a valid absolute URL: ${value}`);
  }
  if (authorityHasUserinfoOrPort(raw.authority)) {
    throw new Error(
      `Share & Save URL must not contain userinfo or a port: ${value}`,
    );
  }
  const canonicalPath = fallbackListingPath(raw.pathname);
  if (!canonicalPath) {
    throw new Error(
      `Share & Save URL must use a canonical /listing/<id>/<slug> path: ${value}`,
    );
  }
  return `https://${KARAFT_ETSY_HOST}${canonicalPath}`;
}

/**
 * Rewrite an API listing URL onto the Share & Save host, keeping the listing
 * path and dropping any query string or fragment.
 */
export function shareSaveUrlFromListingUrl(listingUrl: string): string {
  return canonicalizeShareSaveUrl(listingUrl);
}

/**
 * Listing ID from a Share & Save path `/listing/<id>/...`.
 * Returns null when the URL is not a listing link.
 */
export function shareSaveListingId(value: string): string | null {
  if (isKaraftCanonicalListingUrl(value)) {
    return CANONICAL_LISTING_URL_PATTERN.exec(value)?.[1] ?? null;
  }
  try {
    const canonical = canonicalizeShareSaveUrl(value);
    return CANONICAL_LISTING_URL_PATTERN.exec(canonical)?.[1] ?? null;
  } catch {
    const raw = parseRawAbsoluteUrl(value);
    return raw ? listingIdFromRawPath(raw.pathname) : null;
  }
}

/** True when the Share & Save URL names the same Etsy listing ID. */
export function shareSaveUrlMatchesListingId(
  value: string,
  listingId: string,
): boolean {
  return shareSaveListingId(value) === listingId;
}

export interface OverlayBuyUrlCheck {
  /** Overlay slug, used in the build error so the piece is named. */
  piece: string;
  listingId: string;
  url: string;
}

/**
 * Why an overlay buy URL is rejected, or null when it is valid for this piece.
 * Names the piece and both listing IDs on a mismatch.
 */
export function overlayBuyUrlError(options: OverlayBuyUrlCheck): string | null {
  const { piece, listingId, url } = options;
  const prefix = `Piece ${piece} (listing ${listingId})`;

  if (typeof url !== 'string' || url.trim() === '' || url !== url.trim()) {
    return `${prefix}: overlay etsyShareSaveUrl is missing or not a usable URL`;
  }

  const raw = parseRawAbsoluteUrl(url);
  if (!raw) {
    return `${prefix}: overlay etsyShareSaveUrl is not a valid URL`;
  }

  if (raw.scheme !== 'https') {
    return `${prefix}: overlay etsyShareSaveUrl must use https on ${KARAFT_ETSY_HOST}`;
  }
  if (raw.authority.includes('@')) {
    return `${prefix}: overlay etsyShareSaveUrl must not contain userinfo`;
  }
  if (raw.authority.includes(':')) {
    return `${prefix}: overlay etsyShareSaveUrl must not contain a port`;
  }
  if (raw.authority !== KARAFT_ETSY_HOST) {
    return `${prefix}: overlay etsyShareSaveUrl must be on ${KARAFT_ETSY_HOST}`;
  }
  if (url.includes('?')) {
    return `${prefix}: overlay etsyShareSaveUrl must not contain a query string`;
  }
  if (url.includes('#')) {
    return `${prefix}: overlay etsyShareSaveUrl must not contain a fragment`;
  }

  const rawListingId = listingIdFromRawPath(raw.pathname);
  if (!rawListingId) {
    return `${prefix}: overlay etsyShareSaveUrl has no parseable /listing/<id>/ path`;
  }
  if (rawListingId !== listingId) {
    return `${prefix}: overlay etsyShareSaveUrl listing ID ${rawListingId} does not match piece listing ID ${listingId}`;
  }
  if (!isKaraftCanonicalListingUrl(url)) {
    return `${prefix}: overlay etsyShareSaveUrl must be the canonical listing URL https://${KARAFT_ETSY_HOST}/listing/<id>/<slug> with no trailing slash, encoding, extra segments or dot segments`;
  }

  return null;
}

/** Reject an overlay buy URL that is malformed or points at a different listing. */
export function assertOverlayBuyUrl(options: OverlayBuyUrlCheck): void {
  const error = overlayBuyUrlError(options);
  if (error) {
    throw new Error(error);
  }
}

export function resolveShareSaveUrl(options: {
  listingId: string;
  listingUrl: string;
  overlayUrl?: string;
  piece?: string;
}): string {
  if (options.overlayUrl) {
    assertOverlayBuyUrl({
      piece: options.piece ?? options.listingId,
      listingId: options.listingId,
      url: options.overlayUrl,
    });
    return options.overlayUrl;
  }

  const derived = shareSaveUrlFromListingUrl(options.listingUrl);
  if (!isKaraftCanonicalListingUrl(derived)) {
    throw new Error(
      `Listing ${options.listingId} field url: Share & Save URL must be an https URL on ${KARAFT_ETSY_HOST}`,
    );
  }
  if (!shareSaveUrlMatchesListingId(derived, options.listingId)) {
    throw new Error(
      `Listing ${options.listingId} field url: Share & Save URL listing ID does not match`,
    );
  }
  return derived;
}
