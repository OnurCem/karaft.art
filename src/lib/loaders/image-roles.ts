import { IMAGE_ROLES, type ImageRole } from '../schemas/ids';
import type { PieceOverlay } from '../schemas/overlay';
import type { EtsySnapshotListing } from '../schemas/snapshot';

export interface RankedImage {
  listingImageId: string;
  rank: number;
  role: ImageRole | undefined;
  alt: string;
  hexCode: string | null;
  localPath: string;
  width: number | null;
  height: number | null;
}

function fail(listingId: string, field: string, message: string): never {
  throw new Error(`Listing ${listingId} field ${field}: ${message}`);
}

function generatedAlt(title: string, role: ImageRole | undefined): string {
  return role ? `${title}, ${role}` : `${title}, photo`;
}

/**
 * Default roles follow photo rank: front, rim, base, lifestyle.
 * Overlay `imageRoles` pin a role to an Etsy image ID across reordering.
 */
export function assignImageRoles(
  listing: EtsySnapshotListing,
  overlay: PieceOverlay,
): RankedImage[] {
  const images = [...listing.images].sort((left, right) => left.rank - right.rank);
  const knownIds = new Set(images.map((image) => image.listing_image_id));

  if (overlay.imageRoles) {
    for (const imageId of Object.keys(overlay.imageRoles)) {
      if (!knownIds.has(imageId)) {
        fail(
          listing.listing_id,
          'imageRoles',
          `unknown Etsy image ID ${imageId}`,
        );
      }
    }
  }

  return images.map((image, index) => {
    if (!image.local_path) {
      fail(
        listing.listing_id,
        'images',
        `image ${image.listing_image_id} is missing local_path`,
      );
    }

    const override = overlay.imageRoles?.[image.listing_image_id];
    const defaultRole = IMAGE_ROLES[index];
    const role = override ?? defaultRole;
    const snapshotAlt = image.alt_text?.trim() ?? '';

    return {
      listingImageId: image.listing_image_id,
      rank: image.rank,
      role,
      alt: snapshotAlt.length > 0 ? snapshotAlt : generatedAlt(listing.title, role),
      hexCode: image.hex_code ?? null,
      localPath: image.local_path,
      width: image.full_width ?? null,
      height: image.full_height ?? null,
    };
  });
}

// Re-export the role union so callers can type against the schema helper.
export type { ImageRole };
