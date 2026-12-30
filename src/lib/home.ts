import { COLLECTION_PAGE_META, type CollectionSlug } from './collection';
import { isKaraftProductionBuild, PENDING_PLACEHOLDER_PATTERN } from './legal';
import type { PieceAvailability } from './loaders/availability';
import { COLLECTION_SLUGS } from './schemas/ids';

export const HOME_KILN_LIMIT = 6;

export const HOME_TODO_PLACEHOLDER = '[TODO: home copy pending]';

export const HOME_PAGE_PATH = '/';

export const HOME_DOCUMENT_TITLE =
  'Wheel-thrown stoneware for everyday rituals — Karaft Art';

export const HOME_META_DESCRIPTION =
  'Small-batch ceramic mugs, cups, and plates crafted in Izmir, Turkey.';

export const HOME_HERO_EYEBROW = 'SMALL-BATCH STONEWARE · IZMIR';
export const HOME_HERO_HEADING_LEAD = 'Wheel-thrown stoneware for ';
export const HOME_HERO_HEADING_EMPHASIS = 'everyday rituals.';
export const HOME_HERO_SUBTEXT = HOME_META_DESCRIPTION;
export const HOME_HERO_CTA_LABEL = 'Explore the Collection';
export const HOME_HERO_CTA_HREF = '/mugs/';

export const HOME_COLLECTIONS_HEADING = 'Shop by collection';
export const HOME_KILN_HEADING = 'Fresh from the kiln';

export const HOME_STUDIO_EYEBROW = 'STUDIO & CARE';
export const HOME_STUDIO_HEADING = 'Made slowly, used every day.';
/** Design-board teaser body from PDF p.3 and p.4. */
export const HOME_STUDIO_BODY =
  'Get to know the clay, the making process, and how to care for your stoneware.';
export const HOME_STUDIO_LINK_LABEL = 'Visit the studio →';
export const HOME_STUDIO_HREF = '/studio-and-care/';
export const HOME_STUDIO_IMAGE_ALT =
  'Placeholder studio photograph until Karaft Art supplies a wheel photo.';

export const HOME_COLLECTION_CARD_LABELS: Record<CollectionSlug, string> = {
  mugs: COLLECTION_PAGE_META.mugs.breadcrumb,
  cups: COLLECTION_PAGE_META.cups.breadcrumb,
  plates: COLLECTION_PAGE_META.plates.breadcrumb,
};

export interface HomePieceImage {
  role?: string;
  alt: string;
  src: {
    width: number;
    height: number;
  };
}

export interface HomePiece {
  id: string;
  data: {
    category: CollectionSlug;
    availability: PieceAvailability;
    featured: boolean;
    mature: boolean;
    sortOrder: number;
    images: HomePieceImage[];
  };
}

export interface HomeCopyInput {
  title: string;
  description: string;
  heroEyebrow: string;
  heroHeadingLead: string;
  heroHeadingEmphasis: string;
  heroSubtext: string;
  collectionsHeading: string;
  kilnHeading: string;
  studioEyebrow: string;
  studioHeading: string;
  studioBody: string;
  studioLinkLabel: string;
  studioImageAlt: string;
}

export interface HomeCopyAssertOptions {
  production: boolean;
}

function isSoldOut(availability: PieceAvailability): boolean {
  switch (availability) {
    case 'sold-out':
      return true;
    case 'available':
    case 'made-to-order':
      return false;
    default: {
      const exhaustive: never = availability;
      throw new Error(`Unhandled availability: ${String(exhaustive)}`);
    }
  }
}

function compareHomePieces(left: HomePiece, right: HomePiece): number {
  if (left.data.sortOrder !== right.data.sortOrder) {
    return left.data.sortOrder - right.data.sortOrder;
  }
  return left.id.localeCompare(right.id);
}

/**
 * Home slots never use sold-out or mature pieces (ADR 0003, MC-05).
 * Made-to-order stays eligible because it is not sold out.
 */
export function isHomeEligiblePiece(
  piece: HomePiece,
  options: { excludeMature?: boolean } = {},
): boolean {
  const excludeMature = options.excludeMature ?? true;
  if (isSoldOut(piece.data.availability)) {
    return false;
  }
  if (excludeMature && piece.data.mature) {
    return false;
  }
  return piece.data.images.length > 0;
}

export function selectKilnPieces<T extends HomePiece>(
  pieces: readonly T[],
  options: { excludeMature?: boolean; limit?: number } = {},
): T[] {
  const limit = options.limit ?? HOME_KILN_LIMIT;
  return pieces
    .filter(
      (piece) =>
        piece.data.featured && isHomeEligiblePiece(piece, options),
    )
    .sort(compareHomePieces)
    .slice(0, limit);
}

export function selectHeroPiece<T extends HomePiece>(
  pieces: readonly T[],
  options: { excludeMature?: boolean } = {},
): T | undefined {
  return selectKilnPieces(pieces, { ...options, limit: 1 })[0];
}

export function selectCollectionCardPiece<T extends HomePiece>(
  pieces: readonly T[],
  category: CollectionSlug,
  options: { excludeMature?: boolean } = {},
): T | undefined {
  return pieces
    .filter(
      (piece) =>
        piece.data.category === category && isHomeEligiblePiece(piece, options),
    )
    .sort(compareHomePieces)[0];
}

export function selectCollectionCardPieces<T extends HomePiece>(
  pieces: readonly T[],
  options: { excludeMature?: boolean } = {},
): Record<CollectionSlug, T> {
  const selected = {} as Record<CollectionSlug, T>;
  for (const slug of COLLECTION_SLUGS) {
    const piece = selectCollectionCardPiece(pieces, slug, options);
    if (!piece) {
      throw new Error(
        `Home collection card for "${slug}" needs an available non-mature piece with an image.`,
      );
    }
    selected[slug] = piece;
  }
  return selected;
}

export function pieceCoverImage<T extends HomePieceImage>(
  images: readonly T[],
): T | undefined {
  return images.find((image) => image.role === 'front') ?? images[0];
}

export function pieceLifestyleImage<T extends HomePieceImage>(
  images: readonly T[],
): T | undefined {
  return images.find((image) => image.role === 'lifestyle') ?? pieceCoverImage(images);
}

export function homeCopyFields(input: HomeCopyInput): string[] {
  return [
    input.title,
    input.description,
    input.heroEyebrow,
    input.heroHeadingLead,
    input.heroHeadingEmphasis,
    input.heroSubtext,
    input.collectionsHeading,
    input.kilnHeading,
    input.studioEyebrow,
    input.studioHeading,
    input.studioBody,
    input.studioLinkLabel,
    input.studioImageAlt,
  ];
}

export function findHomeTodoPlaceholders(input: HomeCopyInput): string[] {
  const found = new Set<string>();
  for (const field of homeCopyFields(input)) {
    if (field.includes(HOME_TODO_PLACEHOLDER)) {
      found.add(HOME_TODO_PLACEHOLDER);
    }
    for (const match of field.matchAll(PENDING_PLACEHOLDER_PATTERN)) {
      found.add(match[0]);
    }
    if (/\bTODO\b/i.test(field)) {
      found.add('TODO');
    }
  }
  return [...found];
}

export function homeCopyIsMissing(input: HomeCopyInput): boolean {
  return homeCopyFields(input).some((field) => field.trim().length === 0);
}

export function currentHomeCopy(): HomeCopyInput {
  return {
    title: HOME_DOCUMENT_TITLE,
    description: HOME_META_DESCRIPTION,
    heroEyebrow: HOME_HERO_EYEBROW,
    heroHeadingLead: HOME_HERO_HEADING_LEAD,
    heroHeadingEmphasis: HOME_HERO_HEADING_EMPHASIS,
    heroSubtext: HOME_HERO_SUBTEXT,
    collectionsHeading: HOME_COLLECTIONS_HEADING,
    kilnHeading: HOME_KILN_HEADING,
    studioEyebrow: HOME_STUDIO_EYEBROW,
    studioHeading: HOME_STUDIO_HEADING,
    studioBody: HOME_STUDIO_BODY,
    studioLinkLabel: HOME_STUDIO_LINK_LABEL,
    studioImageAlt: HOME_STUDIO_IMAGE_ALT,
  };
}

/**
 * Missing home copy always fails the build. Production builds also fail on a
 * TODO or pending placeholder, matching the collection and legal gates.
 */
export function assertHomeCopy(
  input: HomeCopyInput,
  options: HomeCopyAssertOptions,
): void {
  if (homeCopyIsMissing(input)) {
    throw new Error('Home page is missing required copy.');
  }

  if (!options.production) {
    return;
  }

  const placeholders = findHomeTodoPlaceholders(input);
  if (placeholders.length > 0) {
    throw new Error(
      `Home page still contains TODO placeholder${placeholders.length === 1 ? '' : 's'}: ${placeholders.join(', ')}.`,
    );
  }
}

export { isKaraftProductionBuild };
