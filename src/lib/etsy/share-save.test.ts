import { describe, expect, it } from 'vitest';
import {
  canonicalizeShareSaveUrl,
  isKaraftShareSaveUrl,
  resolveShareSaveUrl,
  shareSaveListingId,
  shareSaveUrlFromListingUrl,
  shareSaveUrlMatchesListingId,
} from './share-save';

const CLEAN = 'https://karaftart.etsy.com/listing/9000000001/speckled-latte-mug';

describe('Share & Save URL canonicalization', () => {
  it('keeps a clean listing URL unchanged', () => {
    expect(canonicalizeShareSaveUrl(CLEAN)).toBe(CLEAN);
    expect(
      resolveShareSaveUrl({
        listingId: '9000000001',
        listingUrl: CLEAN,
        overlayUrl: CLEAN,
      }),
    ).toBe(CLEAN);
  });

  it('strips utm, ref, other query parameters, and fragments from fallbacks', () => {
    expect(
      shareSaveUrlFromListingUrl(
        'https://www.etsy.com/listing/9000000001/speckled-latte-mug?utm_source=affiliate&utm_campaign=x&ref=track',
      ),
    ).toBe(CLEAN);
    expect(
      shareSaveUrlFromListingUrl(
        'https://karaftart.etsy.com/listing/9000000001/speckled-latte-mug?foo=bar&baz=1',
      ),
    ).toBe(CLEAN);
    expect(
      shareSaveUrlFromListingUrl(
        'https://karaftart.etsy.com/listing/9000000001/speckled-latte-mug#reviews',
      ),
    ).toBe(CLEAN);
    expect(
      resolveShareSaveUrl({
        listingId: '9000000001',
        listingUrl:
          'https://www.etsy.com/listing/9000000001/speckled-latte-mug?utm_source=affiliate&utm_campaign=x&ref=track#shop',
      }),
    ).toBe(CLEAN);
  });

  it('strips tracking parameters and fragments from verified overrides', () => {
    expect(
      resolveShareSaveUrl({
        listingId: '9000000001',
        listingUrl: CLEAN,
        overlayUrl: `${CLEAN}?utm_source=seller`,
      }),
    ).toBe(CLEAN);
    expect(
      resolveShareSaveUrl({
        listingId: '9000000001',
        listingUrl: CLEAN,
        overlayUrl: `${CLEAN}?ref=track&utm_campaign=spring`,
      }),
    ).toBe(CLEAN);
    expect(
      resolveShareSaveUrl({
        listingId: '9000000001',
        listingUrl: CLEAN,
        overlayUrl: `${CLEAN}?custom=1#details`,
      }),
    ).toBe(CLEAN);
  });

  it('reads the listing ID from a Share & Save path and matches the piece ID', () => {
    expect(shareSaveListingId(CLEAN)).toBe('9000000001');
    expect(shareSaveUrlMatchesListingId(CLEAN, '9000000001')).toBe(true);
    expect(shareSaveUrlMatchesListingId(CLEAN, '9000000002')).toBe(false);
    expect(shareSaveListingId('https://karaftart.etsy.com')).toBeNull();
  });

  it('still rejects a non-Share-Save host after canonicalization checks', () => {
    expect(isKaraftShareSaveUrl('https://www.etsy.com/listing/9000000001/speckled-latte-mug')).toBe(
      false,
    );
    expect(() =>
      resolveShareSaveUrl({
        listingId: '9000000001',
        listingUrl: CLEAN,
        overlayUrl: 'https://www.etsy.com/listing/9000000001/speckled-latte-mug?utm_source=x',
      }),
    ).toThrow(/etsyShareSaveUrl/);
  });
});
