import { existsSync } from 'node:fs';
import path from 'node:path';
import {
  resolveShareSaveUrl,
  shareSaveUrlMatchesListingId,
} from '../etsy/share-save';
import type { PieceOverlay } from '../schemas/overlay';
import type { EtsySnapshot, EtsySnapshotListing } from '../schemas/snapshot';
import { mapAvailability, type PieceAvailability, type AvailabilityLabel } from './availability';
import { assignImageRoles, type RankedImage } from './image-roles';

export type UnpublishedReason =
  | 'no-overlay'
  | 'unverified-listing-id'
  | 'retired'
  | 'private';

export interface OverlaySource {
  slug: string;
  filePath: string;
  overlay: PieceOverlay;
  body: string;
  raw: string;
}

export interface MergedPieceImage extends RankedImage {
  /** Path relative to the overlay file, for the content-collection image() helper. */
  src: string;
}

export interface MergedPieceVideo {
  videoId: string;
  width: number;
  height: number;
  localPath: string;
  posterSrc: string | null;
}

export interface MergedPiecePrice {
  amount: number;
  divisor: number;
  currency: string;
  value: number;
}

export interface MergedPiece {
  slug: string;
  filePath: string;
  body: string;
  raw: string;
  etsyListingId: string;
  title: string;
  description: string;
  category: PieceOverlay['category'];
  glaze: string;
  specLine: string;
  specifications: {
    capacity: string;
    clayAndFiring: string;
    dimensions?: string;
    weight?: string;
  };
  care: PieceOverlay['care'];
  careVerified: boolean;
  careConfirmedBy?: PieceOverlay['careConfirmedBy'];
  careConfirmedAt?: PieceOverlay['careConfirmedAt'];
  pairsWith: string[];
  featured: boolean;
  sortOrder: number;
  mature: boolean;
  fulfillment?: PieceOverlay['fulfillment'];
  availability: PieceAvailability;
  availabilityLabel: AvailabilityLabel;
  quantity: number;
  price: MergedPiecePrice | null;
  etsyUrl: string;
  etsyShareSaveUrl: string;
  /**
   * True when the overlay supplied a Share & Save URL. A URL derived from the
   * API listing URL is a development fallback and is not verified (ADR 0006).
   */
  etsyShareSaveVerified: boolean;
  images: MergedPieceImage[];
  video: MergedPieceVideo | null;
}

export interface UnpublishedListing {
  listingId: string;
  slug?: string;
  reason: UnpublishedReason;
}

export interface MergePiecesResult {
  published: MergedPiece[];
  unpublished: UnpublishedListing[];
}

export interface MergePiecesOptions {
  snapshot: EtsySnapshot;
  overlays: OverlaySource[];
  projectRoot: string;
}

function fail(listingId: string, field: string, message: string): never {
  throw new Error(`Listing ${listingId} field ${field}: ${message}`);
}

function formatSnapshotDimensions(listing: EtsySnapshotListing): string | undefined {
  const parts = [listing.item_length, listing.item_width, listing.item_height].filter(
    (value): value is number => typeof value === 'number',
  );
  if (parts.length === 0) {
    return undefined;
  }
  const unit = listing.item_dimensions_unit ? ` ${listing.item_dimensions_unit}` : '';
  return `${parts.join(' × ')}${unit}`;
}

function formatSnapshotWeight(listing: EtsySnapshotListing): string | undefined {
  if (listing.item_weight == null) {
    return undefined;
  }
  const unit = listing.item_weight_unit ? ` ${listing.item_weight_unit}` : '';
  return `${listing.item_weight}${unit}`;
}

function relativeImagePath(overlayFilePath: string, localPath: string, projectRoot: string): string {
  const overlayDir = path.dirname(path.resolve(projectRoot, overlayFilePath));
  const absoluteImage = path.resolve(projectRoot, localPath);
  const relative = path.relative(overlayDir, absoluteImage).split(path.sep).join('/');
  return relative.startsWith('.') ? relative : `./${relative}`;
}

function assertLocalMedia(
  listingId: string,
  field: string,
  localPath: string,
  projectRoot: string,
): void {
  const absolute = path.resolve(projectRoot, localPath);
  if (!existsSync(absolute)) {
    fail(listingId, field, `media file not found at ${localPath}`);
  }
}

function mergeVideo(
  listing: EtsySnapshotListing,
  overlayFilePath: string,
  projectRoot: string,
): MergedPieceVideo | null {
  const active = (listing.videos ?? []).find((video) => video.video_state === 'active');
  if (!active) {
    return null;
  }
  if (!active.local_path) {
    fail(listing.listing_id, 'videos', `video ${active.video_id} is missing local_path`);
  }
  assertLocalMedia(listing.listing_id, 'videos', active.local_path, projectRoot);

  let posterSrc: string | null = null;
  if (active.local_poster_path) {
    assertLocalMedia(
      listing.listing_id,
      'videos',
      active.local_poster_path,
      projectRoot,
    );
    posterSrc = relativeImagePath(overlayFilePath, active.local_poster_path, projectRoot);
  }

  return {
    videoId: active.video_id,
    width: active.width,
    height: active.height,
    localPath: active.local_path,
    posterSrc,
  };
}

function mergePublishedPiece(
  listing: EtsySnapshotListing,
  source: OverlaySource,
  projectRoot: string,
): MergedPiece {
  const availability = mapAvailability(listing, source.overlay);
  const rankedImages = assignImageRoles(listing, source.overlay);

  const images = rankedImages.map((image) => {
    assertLocalMedia(listing.listing_id, 'images', image.localPath, projectRoot);
    return {
      ...image,
      src: relativeImagePath(source.filePath, image.localPath, projectRoot),
    };
  });

  const overlaySpecs = source.overlay.specifications;
  const dimensions = overlaySpecs.dimensions ?? formatSnapshotDimensions(listing);
  const weight = overlaySpecs.weight ?? formatSnapshotWeight(listing);
  const etsyShareSaveUrl = resolveShareSaveUrl({
    listingId: listing.listing_id,
    listingUrl: listing.url,
    overlayUrl: source.overlay.etsyShareSaveUrl,
  });

  return {
    slug: source.slug,
    filePath: source.filePath,
    body: source.body,
    raw: source.raw,
    etsyListingId: listing.listing_id,
    title: listing.title,
    description: listing.description,
    category: source.overlay.category,
    glaze: source.overlay.glaze,
    specLine: source.overlay.specLine,
    specifications: {
      capacity: overlaySpecs.capacity,
      clayAndFiring: overlaySpecs.clayAndFiring,
      ...(dimensions ? { dimensions } : {}),
      ...(weight ? { weight } : {}),
    },
    care: source.overlay.care,
    careVerified: source.overlay.careVerified,
    ...(source.overlay.careConfirmedBy
      ? { careConfirmedBy: source.overlay.careConfirmedBy }
      : {}),
    ...(source.overlay.careConfirmedAt
      ? { careConfirmedAt: source.overlay.careConfirmedAt }
      : {}),
    pairsWith: source.overlay.pairsWith,
    featured: source.overlay.featured,
    sortOrder: source.overlay.sortOrder,
    mature: source.overlay.mature,
    ...(source.overlay.fulfillment ? { fulfillment: source.overlay.fulfillment } : {}),
    availability: availability.availability,
    availabilityLabel: availability.availabilityLabel,
    quantity: listing.quantity,
    price: listing.price
      ? {
          amount: listing.price.amount,
          divisor: listing.price.divisor,
          currency: listing.price.currency_code,
          value: listing.price.amount / listing.price.divisor,
        }
      : null,
    etsyUrl: listing.url,
    etsyShareSaveUrl,
    etsyShareSaveVerified:
      Boolean(source.overlay.etsyShareSaveUrl) &&
      shareSaveUrlMatchesListingId(etsyShareSaveUrl, listing.listing_id),
    images,
    video: mergeVideo(listing, source.filePath, projectRoot),
  };
}

/**
 * Merge snapshot listings with editorial overlays (ADR 0001–0003).
 * A listing without an overlay is not published. An overlay whose listing ID
 * is neither in the snapshot nor in retired_listing_ids is unverified and not
 * published. Retired IDs are not published.
 */
export function mergePieces(options: MergePiecesOptions): MergePiecesResult {
  const retiredIds = new Set(options.snapshot.retired_listing_ids);
  const overlayByListingId = new Map<string, OverlaySource>();

  for (const source of options.overlays) {
    const listingId = source.overlay.etsyListingId;
    const existing = overlayByListingId.get(listingId);
    if (existing) {
      fail(
        listingId,
        'etsyListingId',
        `duplicate overlay listing ID in ${existing.slug} and ${source.slug}`,
      );
    }
    overlayByListingId.set(listingId, source);
  }

  const published: MergedPiece[] = [];
  const unpublished: UnpublishedListing[] = [];
  const seenListingIds = new Set<string>();

  for (const listing of options.snapshot.listings) {
    seenListingIds.add(listing.listing_id);
    const source = overlayByListingId.get(listing.listing_id);

    if (!source) {
      unpublished.push({ listingId: listing.listing_id, reason: 'no-overlay' });
      continue;
    }

    if (listing.is_private) {
      unpublished.push({
        listingId: listing.listing_id,
        slug: source.slug,
        reason: 'private',
      });
      continue;
    }

    published.push(mergePublishedPiece(listing, source, options.projectRoot));
  }

  for (const source of options.overlays) {
    const listingId = source.overlay.etsyListingId;
    if (seenListingIds.has(listingId)) {
      continue;
    }
    if (retiredIds.has(listingId)) {
      unpublished.push({
        listingId,
        slug: source.slug,
        reason: 'retired',
      });
      continue;
    }
    unpublished.push({
      listingId,
      slug: source.slug,
      reason: 'unverified-listing-id',
    });
  }

  published.sort((left, right) => left.slug.localeCompare(right.slug));
  return { published, unpublished };
}

/** Data object stored on the pieces collection entry (image paths as strings). */
export function mergedPieceData(piece: MergedPiece): Record<string, unknown> {
  return {
    etsyListingId: piece.etsyListingId,
    title: piece.title,
    description: piece.description,
    category: piece.category,
    glaze: piece.glaze,
    specLine: piece.specLine,
    specifications: piece.specifications,
    care: piece.care,
    careVerified: piece.careVerified,
    ...(piece.careConfirmedBy ? { careConfirmedBy: piece.careConfirmedBy } : {}),
    ...(piece.careConfirmedAt ? { careConfirmedAt: piece.careConfirmedAt } : {}),
    pairsWith: piece.pairsWith,
    featured: piece.featured,
    sortOrder: piece.sortOrder,
    mature: piece.mature,
    ...(piece.fulfillment ? { fulfillment: piece.fulfillment } : {}),
    availability: piece.availability,
    availabilityLabel: piece.availabilityLabel,
    quantity: piece.quantity,
    price: piece.price,
    etsyUrl: piece.etsyUrl,
    etsyShareSaveUrl: piece.etsyShareSaveUrl,
    etsyShareSaveVerified: piece.etsyShareSaveVerified,
    images: piece.images.map((image) => ({
      listingImageId: image.listingImageId,
      rank: image.rank,
      ...(image.role ? { role: image.role } : {}),
      alt: image.alt,
      hexCode: image.hexCode,
      width: image.width,
      height: image.height,
      src: image.src,
    })),
    video: piece.video
      ? {
          videoId: piece.video.videoId,
          width: piece.video.width,
          height: piece.video.height,
          localPath: piece.video.localPath,
          posterSrc: piece.video.posterSrc,
        }
      : null,
  };
}
