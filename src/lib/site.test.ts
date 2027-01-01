import { describe, expect, it } from 'vitest';
import {
  APPROVED_CONTACT_EMAIL,
  APPROVED_LEGAL_NAME,
  ETSY_SHOP_URL,
  ETSY_TRADEMARK_NOTICE,
  SITE_TAGLINE,
} from './site';

describe('site constants', () => {
  it('keeps the Etsy shop link as the plain Share & Save host URL', () => {
    expect(ETSY_SHOP_URL).toBe('https://karaftart.etsy.com');
  });

  it('uses the exact Etsy API trademark sentence', () => {
    expect(ETSY_TRADEMARK_NOTICE).toBe(
      "The term 'Etsy' is a trademark of Etsy, Inc. This Application uses Etsy's API, but is not endorsed or certified by Etsy.",
    );
  });

  it('describes the studio with accurate ceramics wording', () => {
    expect(SITE_TAGLINE).toBe('Handmade ceramics from Izmir, Turkey.');
  });

  it('exposes a single approved mailto contact constant', () => {
    expect(APPROVED_CONTACT_EMAIL).toBe('karaft.art@gmail.com');
    expect(APPROVED_CONTACT_EMAIL).toBe(APPROVED_CONTACT_EMAIL.trim());
    expect(APPROVED_CONTACT_EMAIL.includes('?')).toBe(false);
  });

  it('exposes the approved legal name', () => {
    expect(APPROVED_LEGAL_NAME).toBe('Nazlı Şenel, trading as Karaft Art');
  });
});
