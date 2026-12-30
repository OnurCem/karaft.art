import type { PieceAvailability } from './loaders/availability';
import type { MergedPiecePrice } from './loaders/merge-pieces';

/** Card availability copy from design/components.md (PDF p.5, p.11). */
export function cardAvailabilityLabel(availability: PieceAvailability): string {
  switch (availability) {
    case 'available':
      return 'In Stock';
    case 'made-to-order':
      return 'Made to Order';
    case 'sold-out':
      return 'Sold Out';
    default: {
      const exhaustive: never = availability;
      throw new Error(`Unhandled availability: ${String(exhaustive)}`);
    }
  }
}

export function formatPiecePrice(price: MergedPiecePrice): string {
  const fractionDigits = Number.isInteger(price.value) ? 0 : 2;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: price.currency,
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: 2,
  }).format(price.value);
}

export function piecePagePath(slug: string): string {
  return `/pieces/${slug}/`;
}

export function categoryPagePath(category: string): string {
  return `/${category}/`;
}
