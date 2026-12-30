import type { PieceOverlay } from '../schemas/overlay';
import type { EtsySnapshotListing } from '../schemas/snapshot';

export const PIECE_AVAILABILITIES = [
  'available',
  'sold-out',
  'made-to-order',
] as const;
export type PieceAvailability = (typeof PIECE_AVAILABILITIES)[number];

export const AVAILABILITY_LABELS = {
  available: 'Available',
  'sold-out': 'Sold Out',
  'made-to-order': 'Made to Order',
} as const;
export type AvailabilityLabel =
  (typeof AVAILABILITY_LABELS)[PieceAvailability];

export interface MappedAvailability {
  availability: PieceAvailability;
  availabilityLabel: AvailabilityLabel;
}

function fail(listingId: string, field: string, message: string): never {
  throw new Error(`Listing ${listingId} field ${field}: ${message}`);
}

/**
 * ADR 0003 availability mapping.
 * sold_out → Sold Out; active with quantity > 0 → Available;
 * Made to Order only from a verified overlay fulfillment label.
 */
export function mapAvailability(
  listing: EtsySnapshotListing,
  overlay: PieceOverlay,
): MappedAvailability {
  switch (listing.state) {
    case 'sold_out': {
      if (listing.quantity !== 0) {
        fail(
          listing.listing_id,
          'quantity',
          'sold_out listings must have quantity 0',
        );
      }
      return {
        availability: 'sold-out',
        availabilityLabel: AVAILABILITY_LABELS['sold-out'],
      };
    }
    case 'active': {
      if (listing.quantity <= 0) {
        fail(
          listing.listing_id,
          'quantity',
          'active listings must have a positive quantity',
        );
      }
      if (overlay.fulfillment === 'made-to-order') {
        return {
          availability: 'made-to-order',
          availabilityLabel: AVAILABILITY_LABELS['made-to-order'],
        };
      }
      if (overlay.fulfillment !== undefined) {
        const exhaustive: never = overlay.fulfillment;
        fail(
          listing.listing_id,
          'fulfillment',
          `unrecognized fulfillment label ${String(exhaustive)}`,
        );
      }
      return {
        availability: 'available',
        availabilityLabel: AVAILABILITY_LABELS.available,
      };
    }
    default: {
      const exhaustive: never = listing.state;
      fail(
        listing.listing_id,
        'state',
        `unrecognized state ${String(exhaustive)}`,
      );
    }
  }
}
