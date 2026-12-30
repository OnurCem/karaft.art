/** Karaft Art Share & Save host. Production Etsy links stay on this host (ADR 0006). */
export const KARAFT_ETSY_HOST = 'karaftart.etsy.com';

const SHARE_SAVE_LISTING_PATH = /^\/listing\/(\d+)(?:\/|$)/;
const EXPLICIT_PORT_PATTERN = /^https:\/\/[^/?#]*:\d+/i;

function urlHasUserinfoOrPort(value: string, parsed: URL): boolean {
  return (
    parsed.username !== '' ||
    parsed.password !== '' ||
    parsed.port !== '' ||
    EXPLICIT_PORT_PATTERN.test(value)
  );
}

export function isKaraftShareSaveUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      url.hostname === KARAFT_ETSY_HOST &&
      !urlHasUserinfoOrPort(value, url)
    );
  } catch {
    return false;
  }
}

/**
 * Overlay buy URLs must be a clean Share & Save listing link: https on
 * karaftart.etsy.com, a `/listing/<id>/` path, and no query, fragment,
 * userinfo or port.
 */
export function isKaraftOverlayBuyUrl(value: string): boolean {
  if (!isKaraftShareSaveUrl(value)) {
    return false;
  }
  if (value.includes('?') || value.includes('#')) {
    return false;
  }
  try {
    const url = new URL(value);
    if (url.search !== '' || url.hash !== '') {
      return false;
    }
    return SHARE_SAVE_LISTING_PATH.test(url.pathname);
  } catch {
    return false;
  }
}

/**
 * Keep only the https Share & Save origin and path. Query strings and
 * fragments are dropped entirely so buy links cannot carry tracking or
 * affiliate parameters (C-08).
 */
export function canonicalizeShareSaveUrl(value: string): string {
  const url = new URL(value);
  return `https://${KARAFT_ETSY_HOST}${url.pathname}`;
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
  try {
    const canonical = canonicalizeShareSaveUrl(value);
    const match = SHARE_SAVE_LISTING_PATH.exec(new URL(canonical).pathname);
    return match?.[1] ?? null;
  } catch {
    return null;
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

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return `${prefix}: overlay etsyShareSaveUrl is not a valid URL`;
  }

  if (parsed.protocol !== 'https:') {
    return `${prefix}: overlay etsyShareSaveUrl must use https on ${KARAFT_ETSY_HOST}`;
  }
  if (parsed.hostname !== KARAFT_ETSY_HOST) {
    return `${prefix}: overlay etsyShareSaveUrl must be on ${KARAFT_ETSY_HOST}`;
  }
  if (parsed.username !== '' || parsed.password !== '') {
    return `${prefix}: overlay etsyShareSaveUrl must not contain userinfo`;
  }
  if (urlHasUserinfoOrPort(url, parsed)) {
    return `${prefix}: overlay etsyShareSaveUrl must not contain a port`;
  }
  if (url.includes('?') || parsed.search !== '') {
    return `${prefix}: overlay etsyShareSaveUrl must not contain a query string`;
  }
  if (url.includes('#') || parsed.hash !== '') {
    return `${prefix}: overlay etsyShareSaveUrl must not contain a fragment`;
  }

  const urlListingId = SHARE_SAVE_LISTING_PATH.exec(parsed.pathname)?.[1] ?? null;
  if (!urlListingId) {
    return `${prefix}: overlay etsyShareSaveUrl has no parseable /listing/<id>/ path`;
  }
  if (urlListingId !== listingId) {
    return `${prefix}: overlay etsyShareSaveUrl listing ID ${urlListingId} does not match piece listing ID ${listingId}`;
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
  if (!isKaraftShareSaveUrl(derived)) {
    throw new Error(
      `Listing ${options.listingId} field url: Share & Save URL must be an https URL on ${KARAFT_ETSY_HOST}`,
    );
  }
  return derived;
}
