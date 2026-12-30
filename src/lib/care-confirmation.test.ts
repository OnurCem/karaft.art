import { describe, expect, it } from 'vitest';
import {
  assertProductionCareConfirmations,
  careConfirmationError,
  hasCareConfirmation,
  isIsoDate,
  overlaySetsCareClaims,
} from './care-confirmation';
import { pieceOverlaySchema, type PieceOverlay } from './schemas/overlay';

const baseOverlay = {
  etsyListingId: '1000001',
  category: 'mugs' as const,
  glaze: 'Oat speckle',
  specLine: '350 ml · Oat Speckle',
  specifications: {
    capacity: '350 ml / 11.8 US fl oz',
    clayAndFiring: 'Stoneware, cone 6',
  },
  care: {
    foodSafe: false,
    leadFree: false,
    microwaveSafe: false,
    dishwasherSafe: false,
  },
  careVerified: false,
};

function overlay(overrides: Record<string, unknown> = {}): PieceOverlay {
  return pieceOverlaySchema.parse({ ...baseOverlay, ...overrides });
}

describe('ISO care confirmation dates', () => {
  it('accepts a calendar date and a full ISO timestamp', () => {
    expect(isIsoDate('2026-12-30')).toBe(true);
    expect(isIsoDate('2026-12-30T12:00:00Z')).toBe(true);
  });

  it('rejects a non-ISO date', () => {
    expect(isIsoDate('30 December 2026')).toBe(false);
    expect(isIsoDate('2026/12/30')).toBe(false);
  });

  it('rejects an impossible calendar date', () => {
    expect(isIsoDate('2026-02-31')).toBe(false);
    expect(isIsoDate('2026-02-31T00:00:00Z')).toBe(false);
    expect(isIsoDate('2026-04-31')).toBe(false);
  });
});

describe('care confirmation fields', () => {
  it('requires owner confirmation together with an ISO date', () => {
    expect(
      hasCareConfirmation({
        careConfirmedBy: 'owner',
        careConfirmedAt: '2026-12-30',
      }),
    ).toBe(true);
    expect(hasCareConfirmation({ careConfirmedBy: 'owner' })).toBe(false);
    expect(hasCareConfirmation({ careConfirmedAt: '2026-12-30' })).toBe(false);
  });

  it('treats careVerified or any true care flag as a care claim', () => {
    expect(overlaySetsCareClaims(overlay())).toBe(false);
    expect(overlaySetsCareClaims(overlay({ careVerified: true }))).toBe(true);
    expect(
      overlaySetsCareClaims(
        overlay({
          care: {
            foodSafe: true,
            leadFree: false,
            microwaveSafe: false,
            dishwasherSafe: false,
          },
        }),
      ),
    ).toBe(true);
  });
});

describe('production care confirmation guard', () => {
  it('allows overlays that set no care claims', () => {
    expect(() =>
      assertProductionCareConfirmations([
        { slug: 'plain-mug', overlay: overlay() },
      ]),
    ).not.toThrow();
  });

  it('allows confirmed care claims', () => {
    expect(() =>
      assertProductionCareConfirmations([
        {
          slug: 'confirmed-mug',
          overlay: overlay({
            careVerified: true,
            care: {
              foodSafe: true,
              leadFree: true,
              microwaveSafe: true,
              dishwasherSafe: true,
            },
            careConfirmedBy: 'owner',
            careConfirmedAt: '2026-12-30',
          }),
        },
      ]),
    ).not.toThrow();
  });

  it('fails with the piece name when careVerified is true without confirmation', () => {
    expect(() =>
      assertProductionCareConfirmations([
        {
          slug: 'speckled-latte-mug',
          overlay: overlay({ careVerified: true }),
        },
      ]),
    ).toThrow(careConfirmationError('speckled-latte-mug'));
  });

  it('fails with the piece name when a care flag is true without confirmation', () => {
    expect(() =>
      assertProductionCareConfirmations([
        {
          slug: 'pairs-demo-cup',
          overlay: overlay({
            care: {
              foodSafe: true,
              leadFree: true,
              microwaveSafe: true,
              dishwasherSafe: true,
            },
          }),
        },
      ]),
    ).toThrow(careConfirmationError('pairs-demo-cup'));
  });
});
