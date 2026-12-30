import {
  canonicalizeShareSaveUrl,
  isKaraftShareSaveUrl,
} from './etsy/share-save';
import { COLLECTION_PAGE_META } from './collection';
import type { PieceAvailability } from './loaders/availability';
import type { MergedPiecePrice } from './loaders/merge-pieces';
import { formatPiecePrice, piecePagePath } from './product-card';
import type { PieceCategory } from './pairs-with';

export const BUY_ON_ETSY_LABEL = 'Buy on Etsy ↗';
export const VIEW_SIMILAR_LABEL = 'View Similar →';
export const ETSY_CHECKOUT_NOTE =
  'Secure checkout & shipping handled via our Etsy shop.';

export interface ProductSpecificationRow {
  label: string;
  value: string;
  /** True for the verified Care row so built tests can isolate care claims. */
  careClaim?: boolean;
}

export interface ProductCareSource {
  careVerified: boolean;
  care: {
    foodSafe: boolean;
    leadFree: boolean;
    microwaveSafe: boolean;
    dishwasherSafe: boolean;
  };
}

export interface ProductSpecificationsSource extends ProductCareSource {
  glaze: string;
  specifications: {
    capacity: string;
    clayAndFiring: string;
    dimensions?: string;
    weight?: string;
  };
}

export function productDocumentTitle(title: string): string {
  return `${title} · Karaft Art`;
}

export function productCanonicalPath(slug: string): string {
  return piecePagePath(slug);
}

/**
 * Desktop and mobile both show the glaze and capacity line (plan 4.10, D7).
 * Capacity already carries metric and US units when the overlay supplies them.
 */
export function productSubtitle(glaze: string, capacity: string): string {
  return `${glaze} · ${capacity}`;
}

const OVERLAY_FRONTMATTER_PATTERN = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/;

/**
 * The pieces loader stores the raw overlay file, including YAML frontmatter.
 * The markdown story is everything after that block.
 */
export function overlayStoryMarkdown(raw: string): string {
  return raw.replace(OVERLAY_FRONTMATTER_PATTERN, '').trim();
}

/**
 * The overlay body is the piece story. The first paragraph is the short
 * tagline shown above the fold on desktop and mobile.
 */
function plainTextFromMarkdown(paragraph: string): string {
  return paragraph
    .replace(/^#{1,6}\s+/, '')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*_]{1,3}([^*_]+)[*_]{1,3}/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

export function productTagline(story: string): string {
  const firstParagraph = overlayStoryMarkdown(story)
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph.length > 0 && !/^#{1,6}\s+/.test(paragraph))
    .map((paragraph) => plainTextFromMarkdown(paragraph))
    .find((paragraph) => paragraph.length > 0);

  return firstParagraph ?? '';
}

export function productMetaDescription(options: {
  title: string;
  tagline: string;
  subtitle: string;
}): string {
  if (options.tagline.length > 0) {
    return options.tagline;
  }
  if (options.subtitle.length > 0) {
    return `${options.title}. ${options.subtitle}.`;
  }
  return `${options.title} from Karaft Art.`;
}

export function productPriceText(price: MergedPiecePrice | null): string | null {
  if (!price) {
    return null;
  }
  return formatPiecePrice(price);
}

export function productAvailabilityPill(
  availability: PieceAvailability,
): string | null {
  switch (availability) {
    case 'available':
      return '• In Stock on Etsy';
    case 'made-to-order':
      return '• Made to Order on Etsy';
    case 'sold-out':
      return null;
    default: {
      const exhaustive: never = availability;
      throw new Error(`Unhandled availability: ${String(exhaustive)}`);
    }
  }
}

export function isPurchasable(availability: PieceAvailability): boolean {
  switch (availability) {
    case 'available':
    case 'made-to-order':
      return true;
    case 'sold-out':
      return false;
    default: {
      const exhaustive: never = availability;
      throw new Error(`Unhandled availability: ${String(exhaustive)}`);
    }
  }
}

export function categoryPath(category: PieceCategory): `/${PieceCategory}/` {
  return COLLECTION_PAGE_META[category].path;
}

export function categoryBreadcrumbName(category: PieceCategory): string {
  return COLLECTION_PAGE_META[category].breadcrumb;
}

/**
 * Purchase CTAs use only the verified Share & Save URL already resolved by
 * the loader. Tracking parameters are never added here.
 */
export function productBuyHref(shareSaveUrl: string, listingId: string): string {
  if (!isKaraftShareSaveUrl(shareSaveUrl)) {
    throw new Error(
      `Listing ${listingId} field etsyShareSaveUrl: must be an https URL on karaftart.etsy.com without userinfo or a port`,
    );
  }
  return canonicalizeShareSaveUrl(shareSaveUrl);
}

function verifiedCareLine(piece: ProductCareSource): string | null {
  if (!piece.careVerified) {
    return null;
  }

  const claims: string[] = [];
  if (piece.care.foodSafe) {
    claims.push('Food safe');
  }
  if (piece.care.leadFree) {
    claims.push('Lead-free');
  }
  if (piece.care.microwaveSafe) {
    claims.push('Microwave safe');
  }
  if (piece.care.dishwasherSafe) {
    claims.push('Dishwasher safe');
  }

  return claims.length > 0 ? claims.join(', ') : null;
}

/**
 * Specification rows come from overlay fields. Care wording appears only when
 * `careVerified` is true (ADR 0002). Missing optional dimensions or weight
 * omit that row rather than inventing a value.
 */
export function productSpecificationRows(
  piece: ProductSpecificationsSource,
): ProductSpecificationRow[] {
  const rows: ProductSpecificationRow[] = [
    { label: 'Capacity', value: piece.specifications.capacity },
  ];

  if (piece.specifications.dimensions) {
    rows.push({
      label: 'Diameter × height',
      value: piece.specifications.dimensions,
    });
  }
  if (piece.specifications.weight) {
    rows.push({ label: 'Weight', value: piece.specifications.weight });
  }

  rows.push(
    { label: 'Clay & firing', value: piece.specifications.clayAndFiring },
    { label: 'Glaze', value: piece.glaze },
  );

  const careLine = verifiedCareLine(piece);
  if (careLine) {
    rows.push({ label: 'Care', value: careLine, careClaim: true });
  }

  return rows;
}

export interface ProductOgImageSource {
  rank: number;
  alt: string;
  width: number | null;
  height: number | null;
  src: {
    width: number;
    height: number;
  };
}

export type ProductOgImageChoice<T extends ProductOgImageSource> =
  | { kind: 'default' }
  | { kind: 'piece'; image: T };

/**
 * Mature pieces keep a normal detail page, but their photos are never used as
 * the Open Graph image (MC-07). Other product pages use the first image by rank.
 */
export function productOgImage<T extends ProductOgImageSource>(
  mature: boolean,
  images: readonly T[] = [],
): ProductOgImageChoice<T> {
  if (mature || images.length === 0) {
    return { kind: 'default' };
  }

  const first = [...images].sort((left, right) => left.rank - right.rank)[0];
  if (!first) {
    return { kind: 'default' };
  }

  return { kind: 'piece', image: first };
}
