import { SITE_NAME } from './site';

/** Default Open Graph image generated from `brand/og-default.svg`. */
export const DEFAULT_OG_IMAGE = '/og-default.png';

/** Alt text specified for the default studio OG image. */
export const DEFAULT_OG_IMAGE_ALT =
  'Karaft Art — handmade stoneware from Izmir, Turkey';

export const DEFAULT_OG_IMAGE_WIDTH = 1200;
export const DEFAULT_OG_IMAGE_HEIGHT = 630;

export const TITLE_SEPARATOR = ' · ';

/**
 * Document titles use the `Page name · Karaft Art` pattern so every route
 * stays unique and readable in tabs and search results.
 */
export function documentTitle(pageName: string): string {
  const trimmed = pageName.trim();
  if (trimmed.length === 0) {
    throw new Error('Document title page name must not be empty');
  }
  if (trimmed === SITE_NAME) {
    return SITE_NAME;
  }
  return `${trimmed}${TITLE_SEPARATOR}${SITE_NAME}`;
}
