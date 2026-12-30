import { describe, expect, it } from 'vitest';
import {
  categoryPath,
  isPurchasable,
  productAvailabilityPill,
  productBuyHref,
  productCanonicalPath,
  productDocumentTitle,
  productMetaDescription,
  productOgImage,
  productPriceText,
  productSpecificationRows,
  productSubtitle,
  productTagline,
} from './product-page';

const verifiedCare = {
  careVerified: true,
  care: {
    foodSafe: true,
    leadFree: true,
    microwaveSafe: true,
    dishwasherSafe: true,
  },
};

describe('product page helpers', () => {
  it('builds a unique document title and trailing-slash canonical path', () => {
    expect(productDocumentTitle('Speckled Latte Mug')).toBe(
      'Speckled Latte Mug · Karaft Art',
    );
    expect(productCanonicalPath('speckled-latte-mug')).toBe(
      '/pieces/speckled-latte-mug/',
    );
  });

  it('builds the glaze and capacity subtitle and the first-paragraph tagline', () => {
    expect(productSubtitle('Oat Speckle', '350 ml / 11.8 US fl oz')).toBe(
      'Oat Speckle · 350 ml / 11.8 US fl oz',
    );
    expect(
      productTagline(
        'A rounded body settles into the palm.\n\nAt 350 ml, it leaves a little room.',
      ),
    ).toBe('A rounded body settles into the palm.');
    expect(
      productTagline(
        '---\netsyListingId: "9000000001"\n---\n\nA rounded body settles into the palm.\n\nSecond paragraph.',
      ),
    ).toBe('A rounded body settles into the palm.');
    expect(productTagline('## Story\n\nA rounded body settles into the palm.')).toBe(
      'A rounded body settles into the palm.',
    );
    expect(productTagline('A **rounded** body with a [soft rim](/pieces/).')).toBe(
      'A rounded body with a soft rim.',
    );
  });

  it('uses the tagline as the meta description', () => {
    expect(
      productMetaDescription({
        title: 'Speckled Latte Mug',
        tagline: 'A rounded body settles into the palm.',
        subtitle: 'Oat Speckle · 350 ml / 11.8 US fl oz',
      }),
    ).toBe('A rounded body settles into the palm.');
  });

  it('formats a snapshot USD price and omits a missing price', () => {
    expect(
      productPriceText({
        amount: 4200,
        divisor: 100,
        currency: 'USD',
        value: 42,
      }),
    ).toBe('$42');
    expect(productPriceText(null)).toBeNull();
  });

  it('maps availability to the detail-page pill or sold-out text', () => {
    expect(productAvailabilityPill('available')).toBe('• In Stock on Etsy');
    expect(productAvailabilityPill('made-to-order')).toBe(
      '• Made to Order on Etsy',
    );
    expect(productAvailabilityPill('sold-out')).toBeNull();
    expect(isPurchasable('available')).toBe(true);
    expect(isPurchasable('made-to-order')).toBe(true);
    expect(isPurchasable('sold-out')).toBe(false);
  });

  it('returns the matching Share & Save URL unchanged', () => {
    expect(
      productBuyHref(
        'https://karaftart.etsy.com/listing/9000000001/speckled-latte-mug',
        '9000000001',
      ),
    ).toBe('https://karaftart.etsy.com/listing/9000000001/speckled-latte-mug');
  });

  it('rejects a buy URL with a query, fragment, or a different listing ID', () => {
    expect(() =>
      productBuyHref(
        'https://karaftart.etsy.com/listing/9000000001/speckled-latte-mug?utm_source=seller&ref=track#details',
        '9000000001',
      ),
    ).toThrow(/query string|fragment/);
    expect(() =>
      productBuyHref(
        'https://karaftart.etsy.com/listing/9000000002/umber-coffee-mug',
        '9000000001',
      ),
    ).toThrow(/listing ID 9000000002 does not match piece listing ID 9000000001/);
  });

  it('rejects a buy URL that is not a Karaft Share & Save link', () => {
    expect(() =>
      productBuyHref('https://www.etsy.com/listing/9000000001/speckled-latte-mug', '9000000001'),
    ).toThrow(/etsyShareSaveUrl/);
  });

  it('omits care wording unless careVerified is true', () => {
    const unverified = productSpecificationRows({
      glaze: 'Olive Dip',
      specifications: {
        capacity: '360 ml',
        clayAndFiring: 'Stoneware',
      },
      careVerified: false,
      care: {
        foodSafe: true,
        leadFree: true,
        microwaveSafe: true,
        dishwasherSafe: true,
      },
    });
    expect(unverified.map((row) => row.label)).toEqual([
      'Capacity',
      'Clay & firing',
      'Glaze',
    ]);
    expect(unverified.some((row) => /food safe|dishwasher|microwave/i.test(row.value))).toBe(
      false,
    );

    const verified = productSpecificationRows({
      glaze: 'Oat Speckle',
      specifications: {
        capacity: '350 ml / 11.8 US fl oz',
        clayAndFiring: 'Speckled buff stoneware · 1,220 °C / 2,228 °F',
        dimensions: '9 × 8 cm / 3.5 × 3.1 in',
        weight: '320 g / 11.3 oz',
      },
      ...verifiedCare,
    });
    expect(verified).toEqual([
      { label: 'Capacity', value: '350 ml / 11.8 US fl oz' },
      { label: 'Diameter × height', value: '9 × 8 cm / 3.5 × 3.1 in' },
      { label: 'Weight', value: '320 g / 11.3 oz' },
      {
        label: 'Clay & firing',
        value: 'Speckled buff stoneware · 1,220 °C / 2,228 °F',
      },
      { label: 'Glaze', value: 'Oat Speckle' },
      {
        label: 'Care',
        value: 'Food safe, Lead-free, Microwave safe, Dishwasher safe',
        careClaim: true,
      },
    ]);
  });

  it('maps each category to its collection path and chooses the product OG image', () => {
    expect(categoryPath('mugs')).toBe('/mugs/');
    expect(categoryPath('cups')).toBe('/cups/');
    expect(categoryPath('plates')).toBe('/plates/');

    const images = [
      {
        rank: 2,
        alt: 'rim',
        width: 1200,
        height: 800,
        src: { width: 1200, height: 800, src: '/rim.png' },
      },
      {
        rank: 1,
        alt: 'front',
        width: 1200,
        height: 800,
        src: { width: 1200, height: 800, src: '/front.png' },
      },
    ];

    expect(productOgImage(true, images)).toEqual({ kind: 'default' });
    expect(productOgImage(false, [])).toEqual({ kind: 'default' });
    expect(productOgImage(false, images)).toEqual({
      kind: 'piece',
      image: images[1],
    });
  });
});
