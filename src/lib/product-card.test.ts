import { describe, expect, it } from 'vitest';
import {
  cardAvailabilityLabel,
  categoryPagePath,
  formatPiecePrice,
  piecePagePath,
} from './product-card';

describe('product card helpers', () => {
  it('maps availability to the card labels from the design boards', () => {
    expect(cardAvailabilityLabel('available')).toBe('In Stock');
    expect(cardAvailabilityLabel('made-to-order')).toBe('Made to Order');
    expect(cardAvailabilityLabel('sold-out')).toBe('Sold Out');
  });

  it('formats whole-dollar prices without cents and keeps fractional prices', () => {
    expect(
      formatPiecePrice({
        amount: 4200,
        divisor: 100,
        currency: 'USD',
        value: 42,
      }),
    ).toBe('$42');
    expect(
      formatPiecePrice({
        amount: 4250,
        divisor: 100,
        currency: 'USD',
        value: 42.5,
      }),
    ).toBe('$42.50');
  });

  it('builds trailing-slash product and category paths', () => {
    expect(piecePagePath('speckled-latte-mug')).toBe(
      '/pieces/speckled-latte-mug/',
    );
    expect(categoryPagePath('mugs')).toBe('/mugs/');
  });
});
