import { describe, expect, it } from 'vitest';
import { ETSY_SHOP_URL, ETSY_TRADEMARK_NOTICE } from './site';

describe('site constants', () => {
  it('keeps the Etsy shop link as the plain Share & Save host URL', () => {
    expect(ETSY_SHOP_URL).toBe('https://karaftart.etsy.com');
  });

  it('uses the exact Etsy API trademark sentence', () => {
    expect(ETSY_TRADEMARK_NOTICE).toBe(
      "The term 'Etsy' is a trademark of Etsy, Inc. This Application uses Etsy's API, but is not endorsed or certified by Etsy.",
    );
  });
});
