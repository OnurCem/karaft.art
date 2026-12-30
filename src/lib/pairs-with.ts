import type { PieceAvailability } from './loaders/availability';
import type { PieceOverlay } from './schemas/overlay';

export const PAIRS_WITH_LIMIT = 3;

export type PieceCategory = PieceOverlay['category'];

export interface PairPiece {
  id: string;
  data: {
    category: PieceCategory;
    availability: PieceAvailability;
    mature: boolean;
    sortOrder: number;
    pairsWith: string[];
  };
}

function isSoldOut(piece: PairPiece): boolean {
  return piece.data.availability === 'sold-out';
}

function compareTopUp(left: PairPiece, right: PairPiece): number {
  if (left.data.sortOrder !== right.data.sortOrder) {
    return left.data.sortOrder - right.data.sortOrder;
  }
  return left.id.localeCompare(right.id);
}

/**
 * Listed pairs keep overlay order. Sold-out pairs are skipped. The row tops up
 * from the same category with available, non-mature pieces, never the current
 * piece (ADR 0003, MC-05). An empty `pairsWith` list hides the section and does
 * not top up (`design/flows.md`). Automatic top-ups exclude mature pieces
 * (MC-05); pieces listed explicitly in `pairsWith` stay shown because they are
 * hand-curated.
 */
export function selectPairsWith<T extends PairPiece>(
  current: T,
  catalog: readonly T[],
  limit = PAIRS_WITH_LIMIT,
): T[] {
  if (current.data.pairsWith.length === 0) {
    return [];
  }

  const bySlug = new Map(catalog.map((piece) => [piece.id, piece]));
  const selected: T[] = [];
  const seen = new Set<string>([current.id]);

  for (const slug of current.data.pairsWith) {
    if (selected.length >= limit) {
      break;
    }
    const candidate = bySlug.get(slug);
    if (!candidate || seen.has(candidate.id) || isSoldOut(candidate)) {
      continue;
    }
    selected.push(candidate);
    seen.add(candidate.id);
  }

  if (selected.length >= limit) {
    return selected;
  }

  const topUps = catalog
    .filter(
      (piece) =>
        piece.data.category === current.data.category &&
        !seen.has(piece.id) &&
        !isSoldOut(piece) &&
        !piece.data.mature,
    )
    .sort(compareTopUp);

  for (const candidate of topUps) {
    if (selected.length >= limit) {
      break;
    }
    selected.push(candidate);
    seen.add(candidate.id);
  }

  return selected;
}

export function collectionBrowsePath(category: PieceCategory): string {
  switch (category) {
    case 'mugs':
      return '/mugs/';
    case 'cups':
      return '/cups/';
    case 'plates':
      return '/plates/';
    default: {
      const exhaustive: never = category;
      throw new Error(`Unhandled category: ${String(exhaustive)}`);
    }
  }
}

export function collectionBrowseLabel(category: PieceCategory): string {
  switch (category) {
    case 'mugs':
      return 'Browse all mugs →';
    case 'cups':
      return 'Browse all cups →';
    case 'plates':
      return 'Browse all plates →';
    default: {
      const exhaustive: never = category;
      throw new Error(`Unhandled category: ${String(exhaustive)}`);
    }
  }
}
