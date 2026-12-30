import { describe, expect, it } from 'vitest';
import {
  assertOverlayBuyUrl,
  canonicalizeShareSaveUrl,
  isKaraftCanonicalListingUrl,
  isKaraftOverlayBuyUrl,
  isKaraftShareSaveUrl,
  overlayBuyUrlError,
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

  it('rejects overlay overrides that carry tracking parameters or fragments', () => {
    expect(() =>
      resolveShareSaveUrl({
        listingId: '9000000001',
        listingUrl: CLEAN,
        overlayUrl: `${CLEAN}?utm_source=seller`,
        piece: 'speckled-latte-mug',
      }),
    ).toThrow(/query string/);
    expect(() =>
      resolveShareSaveUrl({
        listingId: '9000000001',
        listingUrl: CLEAN,
        overlayUrl: `${CLEAN}?ref=track&utm_campaign=spring`,
        piece: 'speckled-latte-mug',
      }),
    ).toThrow(/query string/);
    expect(() =>
      resolveShareSaveUrl({
        listingId: '9000000001',
        listingUrl: CLEAN,
        overlayUrl: `${CLEAN}?custom=1#details`,
        piece: 'speckled-latte-mug',
      }),
    ).toThrow(/query string|fragment/);
    expect(() =>
      resolveShareSaveUrl({
        listingId: '9000000001',
        listingUrl: CLEAN,
        overlayUrl: `${CLEAN}#details`,
        piece: 'speckled-latte-mug',
      }),
    ).toThrow(/fragment/);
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

describe('overlay buy URL guard', () => {
  const piece = 'speckled-latte-mug';
  const listingId = '9000000001';

  it('accepts a matching Share & Save listing URL', () => {
    expect(isKaraftOverlayBuyUrl(CLEAN)).toBe(true);
    expect(
      overlayBuyUrlError({ piece, listingId, url: CLEAN }),
    ).toBeNull();
    expect(() =>
      assertOverlayBuyUrl({ piece, listingId, url: CLEAN }),
    ).not.toThrow();
    expect(
      resolveShareSaveUrl({
        listingId,
        listingUrl: CLEAN,
        overlayUrl: CLEAN,
        piece,
      }),
    ).toBe(CLEAN);
  });

  it('rejects a buy URL whose listing ID does not match the piece', () => {
    const mismatched =
      'https://karaftart.etsy.com/listing/9000000002/umber-coffee-mug';
    expect(overlayBuyUrlError({ piece, listingId, url: mismatched })).toMatch(
      /Piece speckled-latte-mug \(listing 9000000001\).*listing ID 9000000002 does not match piece listing ID 9000000001/,
    );
    expect(() =>
      resolveShareSaveUrl({
        listingId,
        listingUrl: CLEAN,
        overlayUrl: mismatched,
        piece,
      }),
    ).toThrow(/9000000002.*9000000001/);
  });

  it('rejects a buy URL with no parseable listing ID', () => {
    expect(isKaraftOverlayBuyUrl('https://karaftart.etsy.com')).toBe(false);
    expect(
      overlayBuyUrlError({
        piece,
        listingId,
        url: 'https://karaftart.etsy.com',
      }),
    ).toMatch(/no parseable \/listing\/<id>\/ path/);
  });

  it('rejects http, another host, query, fragment, userinfo and port', () => {
    const cases = [
      {
        url: 'http://karaftart.etsy.com/listing/9000000001/speckled-latte-mug',
        pattern: /https/,
      },
      {
        url: 'https://www.etsy.com/listing/9000000001/speckled-latte-mug',
        pattern: /karaftart\.etsy\.com/,
      },
      {
        url: `${CLEAN}?utm_source=seller`,
        pattern: /query string/,
      },
      {
        url: `${CLEAN}#reviews`,
        pattern: /fragment/,
      },
      {
        url: 'https://evil.example@karaftart.etsy.com/listing/9000000001/speckled-latte-mug',
        pattern: /userinfo/,
      },
      {
        url: 'https://karaftart.etsy.com:8443/listing/9000000001/speckled-latte-mug',
        pattern: /port/,
      },
    ] as const;

    for (const testCase of cases) {
      expect(isKaraftOverlayBuyUrl(testCase.url), testCase.url).toBe(false);
      expect(
        overlayBuyUrlError({ piece, listingId, url: testCase.url }),
        testCase.url,
      ).toMatch(testCase.pattern);
    }
  });

  it('covers spoofed hosts, uppercase hosts, slug variants, encoding, extra segments, trailing slashes, empty userinfo or port, and dot segments', () => {
    const cases = [
      {
        url: 'https://karaftart.etsy.com.evil.com/listing/9000000001/speckled-latte-mug',
        pattern: /karaftart\.etsy\.com/,
      },
      {
        url: 'https://evil-karaftart.etsy.com/listing/9000000001/speckled-latte-mug',
        pattern: /karaftart\.etsy\.com/,
      },
      {
        url: 'https://KARAFTART.ETSY.COM/listing/9000000001/speckled-latte-mug',
        pattern: /karaftart\.etsy\.com/,
      },
      {
        url: 'HTTPS://karaftart.etsy.com/listing/9000000001/speckled-latte-mug',
        pattern: /https/,
      },
      {
        url: 'https://karaftart.etsy.com/listing/9000000001',
        pattern: /canonical listing URL/,
      },
      {
        url: 'https://karaftart.etsy.com/listing/9000000001/',
        pattern: /canonical listing URL/,
      },
      {
        url: 'https://karaftart.etsy.com/listing/9000000001/Speckled-Latte-Mug',
        pattern: null,
      },
      {
        url: 'https://karaftart.etsy.com/listing/9000000001/speckled-latte-mug/',
        pattern: /canonical listing URL/,
      },
      {
        url: 'https://karaftart.etsy.com/listing/9000000001/speckled%2Dlatte%2Dmug',
        pattern: /canonical listing URL/,
      },
      {
        url: 'https://karaftart.etsy.com/listing/9000000001/speckled-latte-mug/extra',
        pattern: /canonical listing URL/,
      },
      {
        url: 'https://@karaftart.etsy.com/listing/9000000001/speckled-latte-mug',
        pattern: /userinfo/,
      },
      {
        url: 'https://karaftart.etsy.com:/listing/9000000001/speckled-latte-mug',
        pattern: /port/,
      },
      {
        url: 'https://karaftart.etsy.com/listing/9000000001/../9000000001/speckled-latte-mug',
        pattern: /listing ID|canonical listing URL/,
      },
      {
        url: 'https://karaftart.etsy.com/listing/9000000001/.',
        pattern: /canonical listing URL/,
      },
      {
        url: 'https://karaftart.etsy.com/listing/9000000001/..',
        pattern: /canonical listing URL/,
      },
    ] as const;

    for (const testCase of cases) {
      if (testCase.pattern === null) {
        expect(isKaraftOverlayBuyUrl(testCase.url), testCase.url).toBe(true);
        expect(
          overlayBuyUrlError({ piece, listingId, url: testCase.url }),
          testCase.url,
        ).toBeNull();
        continue;
      }
      expect(isKaraftOverlayBuyUrl(testCase.url), testCase.url).toBe(false);
      expect(isKaraftCanonicalListingUrl(testCase.url), testCase.url).toBe(false);
      expect(
        overlayBuyUrlError({ piece, listingId, url: testCase.url }),
        testCase.url,
      ).toMatch(testCase.pattern);
    }
  });

  it('never emits a non-canonical fallback URL', () => {
    expect(
      canonicalizeShareSaveUrl(
        'https://www.etsy.com/listing/9000000001/speckled-latte-mug/',
      ),
    ).toBe(CLEAN);
    expect(() =>
      canonicalizeShareSaveUrl(
        'https://www.etsy.com/listing/9000000001/speckled-latte-mug/extra',
      ),
    ).toThrow(/canonical/);
    expect(() =>
      resolveShareSaveUrl({
        listingId: '9000000001',
        listingUrl: CLEAN,
        overlayUrl: `${CLEAN}/`,
        piece,
      }),
    ).toThrow(/canonical listing URL/);
  });
});
