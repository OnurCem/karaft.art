import { describe, expect, it } from 'vitest';
import { serializeJsonLd } from './json-ld';
import {
  faqPageJsonLd,
  organizationJsonLd,
  productJsonLd,
  productOfferAvailability,
  productOfferUrl,
  SCHEMA_AVAILABILITY,
  type ProductJsonLdInput,
} from './structured-data';

const SHARE_SAVE =
  'https://karaftart.etsy.com/listing/9000000001/speckled-latte-mug';
const LISTING_URL =
  'https://www.etsy.com/listing/9000000001/speckled-latte-mug?utm_source=api';

const availablePrice = {
  amount: 4200,
  divisor: 100,
  currency: 'USD',
  value: 42,
};

function productInput(
  overrides: Partial<ProductJsonLdInput> = {},
): ProductJsonLdInput {
  return {
    title: 'Speckled Latte Mug',
    description: 'A rounded body settles into the palm.',
    url: 'https://karaft.art/pieces/speckled-latte-mug/',
    images: [
      'https://karaft.art/_astro/9100000001.webp',
      'https://karaft.art/_astro/9100000002.webp',
    ],
    mature: false,
    availability: 'available',
    price: availablePrice,
    etsyShareSaveUrl: SHARE_SAVE,
    etsyShareSaveVerified: true,
    listingUrl: LISTING_URL,
    listingId: '9000000001',
    production: false,
    ...overrides,
  };
}

describe('product JSON-LD', () => {
  it('emits an InStock Offer whose price and currency match the public price', () => {
    const product = productJsonLd(productInput());

    expect(product['@type']).toBe('Product');
    expect(product.name).toBe('Speckled Latte Mug');
    expect(product.offers).toEqual({
      '@type': 'Offer',
      url: SHARE_SAVE,
      price: 42,
      priceCurrency: 'USD',
      availability: SCHEMA_AVAILABILITY.inStock,
      seller: { '@type': 'Organization', name: 'Karaft Art' },
    });
    expect(product.brand).toEqual({
      '@type': 'Organization',
      name: 'Karaft Art',
    });
    expect(product.image).toEqual([
      'https://karaft.art/_astro/9100000001.webp',
      'https://karaft.art/_astro/9100000002.webp',
    ]);
  });

  it('uses MadeToOrder for made-to-order pieces (plan D4)', () => {
    expect(productOfferAvailability('made-to-order')).toBe(
      SCHEMA_AVAILABILITY.madeToOrder,
    );
    expect(productOfferAvailability('available')).toBe(
      SCHEMA_AVAILABILITY.inStock,
    );
    expect(
      productJsonLd(productInput({ availability: 'made-to-order' })).offers
        ?.availability,
    ).toBe(SCHEMA_AVAILABILITY.madeToOrder);
  });

  it('emits OutOfStock when a sold-out piece still has a public price', () => {
    const product = productJsonLd(
      productInput({
        availability: 'sold-out',
        price: { amount: 4400, divisor: 100, currency: 'USD', value: 44 },
      }),
    );

    expect(product.offers?.availability).toBe(SCHEMA_AVAILABILITY.outOfStock);
    expect(product.offers?.price).toBe(44);
  });

  it('omits Offer when a sold-out piece has no public price', () => {
    const product = productJsonLd(
      productInput({
        availability: 'sold-out',
        price: null,
      }),
    );

    expect(product.offers).toBeUndefined();
    expect(JSON.stringify(product)).not.toContain('"Offer"');
  });

  it('omits Offer in production when the Share & Save link is not verified', () => {
    const product = productJsonLd(
      productInput({
        etsyShareSaveVerified: false,
        production: true,
      }),
    );

    expect(product.offers).toBeUndefined();
    expect(JSON.stringify(product)).not.toContain(SHARE_SAVE);
    expect(JSON.stringify(product)).not.toContain('www.etsy.com');
  });

  it('falls back to the listing URL outside production when the link is unverified', () => {
    expect(
      productOfferUrl({
        listingId: '9000000001',
        listingUrl: LISTING_URL,
        etsyShareSaveUrl: SHARE_SAVE,
        etsyShareSaveVerified: false,
        production: false,
      }),
    ).toBe(SHARE_SAVE);

    const product = productJsonLd(
      productInput({
        etsyShareSaveVerified: false,
        production: false,
      }),
    );
    expect(product.offers?.url).toBe(SHARE_SAVE);
  });

  it('treats a verified Share & Save URL as unverified when its listing ID does not match the piece', () => {
    const mismatched =
      'https://karaftart.etsy.com/listing/9000000002/umber-coffee-mug';

    expect(
      productOfferUrl({
        listingId: '9000000001',
        listingUrl: LISTING_URL,
        etsyShareSaveUrl: mismatched,
        etsyShareSaveVerified: true,
        production: true,
      }),
    ).toBeNull();

    const productionProduct = productJsonLd(
      productInput({
        etsyShareSaveUrl: mismatched,
        etsyShareSaveVerified: true,
        production: true,
      }),
    );
    expect(productionProduct.offers).toBeUndefined();
    expect(JSON.stringify(productionProduct)).not.toContain(mismatched);

    expect(
      productOfferUrl({
        listingId: '9000000001',
        listingUrl: LISTING_URL,
        etsyShareSaveUrl: mismatched,
        etsyShareSaveVerified: true,
        production: false,
      }),
    ).toBe(SHARE_SAVE);
  });

  it('rejects a verified offer URL that carries a query string or fragment', () => {
    expect(() =>
      productOfferUrl({
        listingId: '9000000001',
        listingUrl: LISTING_URL,
        etsyShareSaveUrl: `${SHARE_SAVE}?utm_source=seller#reviews`,
        etsyShareSaveVerified: true,
        production: true,
      }),
    ).toThrow(/query string|fragment/);
  });

  it('uses a matching verified Share & Save URL as the offer url', () => {
    expect(
      productOfferUrl({
        listingId: '9000000001',
        listingUrl: LISTING_URL,
        etsyShareSaveUrl: SHARE_SAVE,
        etsyShareSaveVerified: true,
        production: true,
      }),
    ).toBe(SHARE_SAVE);
  });

  it('omits the image property for mature pieces', () => {
    const product = productJsonLd(
      productInput({
        mature: true,
        title: 'Synthetic Mature Cup',
        images: ['https://karaft.art/_astro/9100000101.webp'],
      }),
    );

    expect(product.image).toBeUndefined();
    expect(JSON.stringify(product)).not.toContain('9100000101');
  });

  it('never fabricates ratings, reviews, identifiers, or Etsy as brand or seller', () => {
    const serialized = JSON.stringify(productJsonLd(productInput()));

    expect(serialized).not.toMatch(
      /aggregateRating|"review"|gtin|"sku"|shippingDetails|hasMerchantReturnPolicy/i,
    );
    expect(serialized).not.toMatch(/"name":"Etsy"/);
    expect(productJsonLd(productInput()).brand.name).toBe('Karaft Art');
    expect(productJsonLd(productInput()).offers?.seller.name).toBe('Karaft Art');
  });

  it('escapes a title that contains a script-breaking payload', () => {
    const product = productJsonLd(
      productInput({
        title: '</script><script>alert(1)</script>',
      }),
    );
    const serialized = serializeJsonLd(product);

    expect(serialized).not.toContain('<');
    expect(serialized).toContain('\\u003c/script\\u003e');
    expect(JSON.parse(serialized)).toEqual(product);
  });
});

describe('FAQPage JSON-LD', () => {
  it('copies questions and answers from the same FAQ items the page renders', () => {
    const faqs = [
      {
        question: 'Are the mugs dishwasher and microwave safe?',
        answer: 'Check the care notes on the individual Etsy listing.',
      },
      {
        question: 'What does "Made to Order" mean?',
        answer: 'Made to Order means the mug is finished for you after purchase.',
      },
    ];

    expect(faqPageJsonLd(faqs)).toEqual({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: [
        {
          '@type': 'Question',
          name: faqs[0]?.question,
          acceptedAnswer: {
            '@type': 'Answer',
            text: faqs[0]?.answer,
          },
        },
        {
          '@type': 'Question',
          name: faqs[1]?.question,
          acceptedAnswer: {
            '@type': 'Answer',
            text: faqs[1]?.answer,
          },
        },
      ],
    });
  });

  it('omits FAQPage when a collection has no FAQs', () => {
    expect(faqPageJsonLd([])).toBeNull();
    expect(faqPageJsonLd(undefined)).toBeNull();
  });
});

describe('Organization JSON-LD', () => {
  it('names Karaft Art, uses the site URL, omits logo, and lists the shop sameAs', () => {
    expect(organizationJsonLd('https://karaft.art')).toEqual({
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: 'Karaft Art',
      url: 'https://karaft.art/',
      sameAs: ['https://karaftart.etsy.com'],
    });
    expect(organizationJsonLd('https://karaft.art')).not.toHaveProperty('logo');
  });

  it('omits Organization sameAs and Product offers in preview mode', () => {
    expect(
      organizationJsonLd('https://onurcem.github.io', { preview: true }),
    ).toEqual({
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: 'Karaft Art',
      url: 'https://onurcem.github.io/',
    });

    const product = productJsonLd(productInput({ preview: true }));
    expect(product).not.toHaveProperty('offers');
    expect(product).not.toHaveProperty('url');
    expect(JSON.stringify(product)).not.toMatch(/etsy\.com/i);
  });
});
