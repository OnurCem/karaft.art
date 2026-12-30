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

export type HomeHeroSlot<T extends HomePiece> =
  | { kind: 'featured'; piece: T }
  | { kind: 'catalog'; piece: T }
  | { kind: 'neutral' };

export type HomeCollectionCardSlot<T extends HomePiece> =
  | { kind: 'available'; piece: T }
  | { kind: 'sold-out'; piece: T }
  | { kind: 'neutral' };

export interface HomeCatalogResolution<T extends HomePiece> {
  hero: HomeHeroSlot<T>;
  collectionCards: Record<CollectionSlug, HomeCollectionCardSlot<T>>;
  kilnPieces: T[];
  warnings: string[];
}

function hasHomeImage(piece: HomePiece): boolean {
  return piece.data.images.length > 0;
}

function isNonMatureHomePiece(
  piece: HomePiece,
  options: { excludeMature?: boolean } = {},
): boolean {
  const excludeMature = options.excludeMature ?? true;
  return !(excludeMature && piece.data.mature) && hasHomeImage(piece);
}

function selectEligibleCatalogPiece<T extends HomePiece>(
  pieces: readonly T[],
  options: { excludeMature?: boolean } = {},
): T | undefined {
  return pieces
    .filter((piece) => isHomeEligiblePiece(piece, options))
    .sort(compareHomePieces)[0];
}

/**
 * Hero order: featured eligible pieces, then any eligible catalog piece, then
 * a neutral brand frame. Mature pieces never fill the slot.
 */
export function selectHeroSlot<T extends HomePiece>(
  pieces: readonly T[],
  options: { excludeMature?: boolean } = {},
): HomeHeroSlot<T> {
  const featured = selectHeroPiece(pieces, options);
  if (featured) {
    return { kind: 'featured', piece: featured };
  }

  const catalogPiece = selectEligibleCatalogPiece(pieces, options);
  if (catalogPiece) {
    return { kind: 'catalog', piece: catalogPiece };
  }

  return { kind: 'neutral' };
}

export function selectCollectionCardPiece<T extends HomePiece>(
  pieces: readonly T[],
  category: CollectionSlug,
  options: { excludeMature?: boolean } = {},
): T | undefined {
  const slot = selectCollectionCardSlot(pieces, category, options);
  switch (slot.kind) {
    case 'available':
    case 'sold-out':
      return slot.piece;
    case 'neutral':
      return undefined;
    default: {
      const exhaustive: never = slot;
      throw new Error(`Unhandled collection card slot: ${String(exhaustive)}`);
    }
  }
}

/**
 * Collection cards prefer an available non-mature image, then a sold-out
 * non-mature image, then a neutral Soft Clay frame. Mature pieces never fill
 * the slot.
 */
export function selectCollectionCardSlot<T extends HomePiece>(
  pieces: readonly T[],
  category: CollectionSlug,
  options: { excludeMature?: boolean } = {},
): HomeCollectionCardSlot<T> {
  const inCategory = pieces.filter(
    (piece) =>
      piece.data.category === category && isNonMatureHomePiece(piece, options),
  );

  const available = inCategory
    .filter((piece) => isHomeEligiblePiece(piece, options))
    .sort(compareHomePieces)[0];
  if (available) {
    return { kind: 'available', piece: available };
  }

  const soldOut = inCategory
    .filter((piece) => isSoldOut(piece.data.availability))
    .sort(compareHomePieces)[0];
  if (soldOut) {
    return { kind: 'sold-out', piece: soldOut };
  }

  return { kind: 'neutral' };
}

export function selectCollectionCardSlots<T extends HomePiece>(
  pieces: readonly T[],
  options: { excludeMature?: boolean } = {},
): Record<CollectionSlug, HomeCollectionCardSlot<T>> {
  const selected = {} as Record<CollectionSlug, HomeCollectionCardSlot<T>>;
  for (const slug of COLLECTION_SLUGS) {
    selected[slug] = selectCollectionCardSlot(pieces, slug, options);
  }
  return selected;
}

export function resolveHomeCatalog<T extends HomePiece>(
  pieces: readonly T[],
  options: { excludeMature?: boolean } = {},
): HomeCatalogResolution<T> {
  const hero = selectHeroSlot(pieces, options);
  const collectionCards = selectCollectionCardSlots(pieces, options);
  const kilnPieces = selectKilnPieces(pieces, options);
  const warnings: string[] = [];

  switch (hero.kind) {
    case 'featured':
      break;
    case 'catalog':
      warnings.push(
        `Home hero fell back to catalog piece "${hero.piece.id}" because no featured piece was eligible.`,
      );
      break;
    case 'neutral':
      warnings.push(
        'Home hero used the neutral brand frame because no eligible piece image was available.',
      );
      break;
    default: {
      const exhaustive: never = hero;
      throw new Error(`Unhandled hero slot: ${String(exhaustive)}`);
    }
  }

  if (kilnPieces.length === 0) {
    warnings.push(
      'Home "Fresh from the kiln" is hidden because no featured piece was eligible.',
    );
  }

  for (const slug of COLLECTION_SLUGS) {
    const slot = collectionCards[slug];
    switch (slot.kind) {
      case 'available':
        break;
      case 'sold-out':
        warnings.push(
          `Home collection card for "${slug}" fell back to sold-out piece "${slot.piece.id}".`,
        );
        break;
      case 'neutral':
        warnings.push(
          `Home collection card for "${slug}" used the neutral frame because no non-mature image was available.`,
        );
        break;
      default: {
        const exhaustive: never = slot;
        throw new Error(`Unhandled collection card slot: ${String(exhaustive)}`);
      }
    }
  }

  return { hero, collectionCards, kilnPieces, warnings };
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
