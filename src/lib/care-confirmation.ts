import type { PieceOverlay } from './schemas/overlay';

/** Owner confirmation value required before production care claims may ship. */
export const CARE_CONFIRMED_BY_OWNER = 'owner';

const ISO_DATE_PATTERN =
  /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?)?$/;

export interface CareConfirmationFields {
  careConfirmedBy?: string;
  careConfirmedAt?: string;
}

export interface CareClaimFields extends CareConfirmationFields {
  careVerified: boolean;
  care: {
    foodSafe: boolean;
    leadFree: boolean;
    microwaveSafe: boolean;
    dishwasherSafe: boolean;
  };
}

function isRealUtcDate(year: number, month: number, day: number): boolean {
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

/**
 * True when `value` is a real ISO calendar date (`YYYY-MM-DD`) or a full
 * ISO-8601 timestamp. Impossible dates such as 2026-02-31 are rejected.
 * Production overlays use this for `careConfirmedAt`.
 */
export function isIsoDate(value: string): boolean {
  const match = ISO_DATE_PATTERN.exec(value);
  if (!match) {
    return false;
  }

  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  if (!isRealUtcDate(year, month, day)) {
    return false;
  }

  if (value.length === 10) {
    return true;
  }

  const parsed = new Date(value);
  return !Number.isNaN(parsed.getTime());
}

/** True when the overlay records an explicit owner confirmation and ISO date. */
export function hasCareConfirmation(fields: CareConfirmationFields): boolean {
  return (
    fields.careConfirmedBy === CARE_CONFIRMED_BY_OWNER &&
    typeof fields.careConfirmedAt === 'string' &&
    isIsoDate(fields.careConfirmedAt)
  );
}

/**
 * True when the overlay asserts a verified care status or any of the
 * food-safe, lead-free, microwave-safe or dishwasher-safe flags.
 */
export function overlaySetsCareClaims(fields: CareClaimFields): boolean {
  return (
    fields.careVerified ||
    fields.care.foodSafe ||
    fields.care.leadFree ||
    fields.care.microwaveSafe ||
    fields.care.dishwasherSafe
  );
}

export function careConfirmationError(slug: string): string {
  return `Piece ${slug} sets careVerified or care flags without owner confirmation (careConfirmedBy: owner and careConfirmedAt as an ISO date).`;
}

/**
 * Production builds refuse overlays that set care claims without an explicit
 * owner confirmation. Fixture and non-production builds skip this check.
 */
export function assertProductionCareConfirmations(
  overlays: readonly { slug: string; overlay: PieceOverlay }[],
): void {
  for (const item of overlays) {
    if (!overlaySetsCareClaims(item.overlay)) {
      continue;
    }
    if (hasCareConfirmation(item.overlay)) {
      continue;
    }
    throw new Error(careConfirmationError(item.slug));
  }
}
