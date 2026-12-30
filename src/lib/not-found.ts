import { COLLECTION_PAGE_META } from './collection';
import { COLLECTION_SLUGS } from './schemas/ids';
import { ETSY_SHOP_URL } from './site';

/** Document title for the static 404 page. */
export const NOT_FOUND_DOCUMENT_TITLE = 'Page not found · Karaft Art';

/** Meta description. No product or catalog claims. */
export const NOT_FOUND_META_DESCRIPTION =
  'This page is not on the Karaft Art site.';

/**
 * Design-board H1 from design/flows.md §2.5.
 * The page is a recovery screen, not a product page.
 */
export const NOT_FOUND_HEADING = "This piece isn't here";

/** One muted line that points visitors to the collections. */
export const NOT_FOUND_LEDE =
  'The page you asked for is not on this site. Browse a collection, or visit the shop.';

export const NOT_FOUND_HOME_HREF = '/';
export const NOT_FOUND_HOME_LABEL = 'Back to Karaft Art →';

export const NOT_FOUND_SHOP_LABEL = 'Visit Etsy Shop ↗';
export const NOT_FOUND_SHOP_HREF = ETSY_SHOP_URL;

/**
 * Collection recovery links. These routes exist even when the catalog is
 * empty or every piece is sold out.
 */
export const NOT_FOUND_COLLECTION_LINKS = COLLECTION_SLUGS.map((slug) => ({
  href: COLLECTION_PAGE_META[slug].path,
  label: `${COLLECTION_PAGE_META[slug].breadcrumb} →`,
}));

export function notFoundCopyFields(): string[] {
  return [
    NOT_FOUND_DOCUMENT_TITLE,
    NOT_FOUND_META_DESCRIPTION,
    NOT_FOUND_HEADING,
    NOT_FOUND_LEDE,
    NOT_FOUND_HOME_LABEL,
    NOT_FOUND_SHOP_LABEL,
    ...NOT_FOUND_COLLECTION_LINKS.map((link) => link.label),
  ];
}
