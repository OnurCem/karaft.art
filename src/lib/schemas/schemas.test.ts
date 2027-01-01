import { describe, expect, it } from 'vitest';
import {
  collectionSchema,
  etsySnapshotListingSchema,
  etsySnapshotSchema,
  createPieceOverlaySchema,
  pieceOverlaySchema,
} from './index';

const validOverlay = {
  etsyListingId: '1000001',
  category: 'mugs',
  glaze: 'Oat speckle',
  specLine: '350 ml · Oat Speckle',
  specifications: {
    capacity: '350 ml / 11.8 US fl oz',
    clayAndFiring: 'Stoneware, cone 6',
  },
  care: {
    foodSafe: true,
    leadFree: true,
    microwaveSafe: true,
    dishwasherSafe: true,
  },
  careVerified: false,
  pairsWith: ['fixture-cup'],
  featured: true,
  sortOrder: 1,
  imageRoles: {
    '2000001': 'front',
    '2000002': 'rim',
  },
  fulfillment: 'made-to-order',
  etsyShareSaveUrl: 'https://karaftart.etsy.com/listing/1000001/fixture-mug',
};

const validListing = {
  listing_id: '1000001',
  shop_id: '10001',
  title: 'Fixture stoneware mug',
  description: 'A synthetic listing used only in tests.',
  state: 'active',
  quantity: 2,
  price: {
    amount: 4200,
    divisor: 100,
    currency_code: 'USD',
  },
  url: 'https://example.test/listing/1000001',
  images: [
    {
      listing_image_id: '2000001',
      rank: 1,
      url_fullxfull: 'https://example.test/images/2000001.jpg',
      full_width: 1600,
      full_height: 1200,
      alt_text: 'Front view of a synthetic mug',
      hex_code: 'C4B8A8',
    },
  ],
  videos: [
    {
      video_id: '3000001',
      video_url: 'https://example.test/videos/3000001.mp4',
      thumbnail_url: 'https://example.test/videos/3000001.jpg',
      width: 1600,
      height: 1200,
      video_state: 'active',
    },
  ],
  tags: ['mug', 'stoneware'],
};

const validSnapshot = {
  shop_id: '10001',
  generated_at: '2026-12-30T00:00:00.000Z',
  listings: [validListing],
  retired_listing_ids: ['1000009'],
};

const validCollection = {
  title: 'Mugs',
  intro: 'Everyday stoneware mugs from the studio.',
  buyingGuide: {
    heading: 'Find your daily mug',
    sections: [
      { title: 'Capacity', body: 'Choose a size that matches how you drink.' },
      { title: 'Handle', body: 'A comfortable handle matters for daily use.' },
      { title: 'Glaze', body: 'Each glaze fires a little differently.' },
      { title: 'Care', body: 'Follow the verified care notes on each piece.' },
      { title: 'Gifting', body: 'Sold-out pieces stay listed for reference.' },
    ],
  },
  faqs: [
    { question: 'Are the mugs food safe?', answer: 'Only when the overlay marks care as verified.' },
    { question: 'Where do I buy?', answer: 'Every purchase goes to the matching Etsy listing.' },
    { question: 'What if a piece is sold out?', answer: 'The page stays up with a View Similar link.' },
    { question: 'Do you ship?', answer: 'Shipping is handled by Etsy on the listing page.' },
  ],
};

describe('piece overlay schema', () => {
  it('accepts a valid overlay', () => {
    const result = pieceOverlaySchema.safeParse(validOverlay);
    expect(result.success).toBe(true);
    expect(result.data?.mature).toBe(false);
  });

  it('accepts an overlay with mature set by hand', () => {
    const result = pieceOverlaySchema.safeParse({
      ...validOverlay,
      mature: true,
    });
    expect(result.success).toBe(true);
    expect(result.data?.mature).toBe(true);
  });

  it('rejects an overlay without etsyListingId', () => {
    const { etsyListingId: _omitted, ...withoutId } = validOverlay;
    const result = pieceOverlaySchema.safeParse(withoutId);
    expect(result.success).toBe(false);
  });

  it('rejects an unknown category', () => {
    const result = pieceOverlaySchema.safeParse({
      ...validOverlay,
      category: 'bowls',
    });
    expect(result.success).toBe(false);
  });

  it('rejects an unknown overlay key such as a misspelled mature flag', () => {
    const result = pieceOverlaySchema.safeParse({
      ...validOverlay,
      matur: true,
    });
    expect(result.success).toBe(false);
  });

  it('rejects a buy-link override that contains userinfo', () => {
    const result = pieceOverlaySchema.safeParse({
      ...validOverlay,
      etsyShareSaveUrl: 'https://evil.example@karaftart.etsy.com/listing/1000001/fixture-mug',
    });
    expect(result.success).toBe(false);
  });

  it('rejects a buy-link override that contains a port', () => {
    const result = pieceOverlaySchema.safeParse({
      ...validOverlay,
      etsyShareSaveUrl: 'https://karaftart.etsy.com:8443/listing/1000001/fixture-mug',
    });
    expect(result.success).toBe(false);
  });

  it('accepts a buy-link override whose listing ID matches the piece', () => {
    const result = pieceOverlaySchema.safeParse(validOverlay);
    expect(result.success).toBe(true);
    expect(result.data?.etsyShareSaveUrl).toBe(validOverlay.etsyShareSaveUrl);
  });

  it('rejects a buy-link override whose listing ID does not match the piece', () => {
    const result = pieceOverlaySchema.safeParse({
      ...validOverlay,
      etsyShareSaveUrl: 'https://karaftart.etsy.com/listing/1000002/other-mug',
    });
    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error?.issues ?? [])).toMatch(
      /listing ID 1000002 does not match piece listing ID 1000001/,
    );
  });

  it('rejects a buy-link override with no parseable listing ID', () => {
    const result = pieceOverlaySchema.safeParse({
      ...validOverlay,
      etsyShareSaveUrl: 'https://karaftart.etsy.com',
    });
    expect(result.success).toBe(false);
  });

  it('rejects a buy-link override that uses http', () => {
    const result = pieceOverlaySchema.safeParse({
      ...validOverlay,
      etsyShareSaveUrl: 'http://karaftart.etsy.com/listing/1000001/fixture-mug',
    });
    expect(result.success).toBe(false);
  });

  it('rejects a buy-link override on another host', () => {
    const result = pieceOverlaySchema.safeParse({
      ...validOverlay,
      etsyShareSaveUrl: 'https://www.etsy.com/listing/1000001/fixture-mug',
    });
    expect(result.success).toBe(false);
  });

  it('names the piece in the inner buy-URL schema error', () => {
    const result = createPieceOverlaySchema('fixture-mug').safeParse({
      ...validOverlay,
      etsyShareSaveUrl: 'https://karaftart.etsy.com/listing/1000002/other-mug',
    });
    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error?.issues ?? [])).toMatch(
      /Piece fixture-mug \(listing 1000001\).*listing ID 1000002 does not match piece listing ID 1000001/,
    );
  });

  it('rejects a buy URL with surrounding whitespace and names the piece', () => {
    const clean = validOverlay.etsyShareSaveUrl;
    const cases = [
      { label: 'leading space', url: ` ${clean}` },
      { label: 'trailing space', url: `${clean} ` },
      { label: 'leading tab', url: `\t${clean}` },
      { label: 'trailing tab', url: `${clean}\t` },
      { label: 'leading newline', url: `\n${clean}` },
      { label: 'trailing newline', url: `${clean}\n` },
      { label: 'leading NBSP', url: `\u00A0${clean}` },
      { label: 'trailing NBSP', url: `${clean}\u00A0` },
      { label: 'leading em space', url: `\u2003${clean}` },
      { label: 'trailing em space', url: `${clean}\u2003` },
      { label: 'leading narrow NBSP', url: `\u202F${clean}` },
      { label: 'trailing narrow NBSP', url: `${clean}\u202F` },
      { label: 'leading ideographic space', url: `\u3000${clean}` },
      { label: 'trailing ideographic space', url: `${clean}\u3000` },
    ] as const;

    for (const testCase of cases) {
      const result = createPieceOverlaySchema('fixture-mug').safeParse({
        ...validOverlay,
        etsyShareSaveUrl: testCase.url,
      });
      expect(result.success, testCase.label).toBe(false);
      expect(JSON.stringify(result.error?.issues ?? []), testCase.label).toMatch(
        /Piece fixture-mug \(listing 1000001\).*etsyShareSaveUrl is missing or not a usable URL/,
      );
      expect(result.data?.etsyShareSaveUrl, testCase.label).toBeUndefined();
    }
  });

  it('rejects a buy-link override that contains a query or fragment', () => {
    expect(
      pieceOverlaySchema.safeParse({
        ...validOverlay,
        etsyShareSaveUrl:
          'https://karaftart.etsy.com/listing/1000001/fixture-mug?utm_source=seller',
      }).success,
    ).toBe(false);
    expect(
      pieceOverlaySchema.safeParse({
        ...validOverlay,
        etsyShareSaveUrl:
          'https://karaftart.etsy.com/listing/1000001/fixture-mug#reviews',
      }).success,
    ).toBe(false);
  });

  it('accepts owner care confirmation with an ISO date', () => {
    const result = pieceOverlaySchema.safeParse({
      ...validOverlay,
      careVerified: true,
      careConfirmedBy: 'owner',
      careConfirmedAt: '2026-12-30',
    });
    expect(result.success).toBe(true);
  });

  it('rejects care confirmation that is missing the ISO date', () => {
    const result = pieceOverlaySchema.safeParse({
      ...validOverlay,
      careConfirmedBy: 'owner',
    });
    expect(result.success).toBe(false);
  });

  it('rejects a non-ISO care confirmation date', () => {
    const result = pieceOverlaySchema.safeParse({
      ...validOverlay,
      careConfirmedBy: 'owner',
      careConfirmedAt: '30 December 2026',
    });
    expect(result.success).toBe(false);
  });

  it('rejects an impossible care confirmation date', () => {
    const result = pieceOverlaySchema.safeParse({
      ...validOverlay,
      careConfirmedBy: 'owner',
      careConfirmedAt: '2026-02-31',
    });
    expect(result.success).toBe(false);
  });
});

describe('Etsy snapshot schema', () => {
  it('accepts a valid snapshot', () => {
    const result = etsySnapshotSchema.safeParse(validSnapshot);
    expect(result.success).toBe(true);
  });

  it('accepts a sold-out listing', () => {
    const result = etsySnapshotListingSchema.safeParse({
      ...validListing,
      state: 'sold_out',
      quantity: 0,
    });
    expect(result.success).toBe(true);
  });

  it('rejects a snapshot listing with an unrecognized state', () => {
    const result = etsySnapshotListingSchema.safeParse({
      ...validListing,
      state: 'draft',
    });
    expect(result.success).toBe(false);
  });
});

describe('collection schema', () => {
  it('accepts a valid collection', () => {
    const result = collectionSchema.safeParse(validCollection);
    expect(result.success).toBe(true);
  });

  it('accepts a collection marked pending owner review', () => {
    const result = collectionSchema.safeParse({
      ...validCollection,
      reviewStatus: 'pending-owner-review',
    });
    expect(result.success).toBe(true);
  });

  it('rejects an unknown review status', () => {
    const result = collectionSchema.safeParse({
      ...validCollection,
      reviewStatus: 'needs-rewrite',
    });
    expect(result.success).toBe(false);
  });
});
