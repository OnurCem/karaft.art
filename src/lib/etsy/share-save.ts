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
 * Rewrite an API listing URL onto the Share & Save host, keeping the listing path.
 * Seller-supplied overrides are validated separately and used as-is.
 */
export function shareSaveUrlFromListingUrl(listingUrl: string): string {
  const source = new URL(listingUrl);
  return `https://${KARAFT_ETSY_HOST}${source.pathname}${source.search}`;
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
