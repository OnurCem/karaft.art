/** Karaft Art Share & Save host. Production Etsy links stay on this host (ADR 0006). */
export const KARAFT_ETSY_HOST = 'karaftart.etsy.com';

export function isKaraftShareSaveUrl(value: string): boolean {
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

const SHARE_SAVE_LISTING_PATH = /^\/listing\/(\d+)(?:\/|$)/;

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

export function resolveShareSaveUrl(options: {
  listingId: string;
  listingUrl: string;
  overlayUrl?: string;
}): string {
  if (options.overlayUrl) {
    if (!isKaraftShareSaveUrl(options.overlayUrl)) {
      throw new Error(
        `Listing ${options.listingId} field etsyShareSaveUrl: must be an https URL on ${KARAFT_ETSY_HOST} without userinfo or a port`,
      );
    }
    return canonicalizeShareSaveUrl(options.overlayUrl);
  }

  const derived = shareSaveUrlFromListingUrl(options.listingUrl);
  if (!isKaraftShareSaveUrl(derived)) {
    throw new Error(
      `Listing ${options.listingId} field url: Share & Save URL must be an https URL on ${KARAFT_ETSY_HOST}`,
    );
  }
  return derived;
}
