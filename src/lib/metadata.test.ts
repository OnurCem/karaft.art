import { describe, expect, it } from 'vitest';
import {
  DEFAULT_OG_IMAGE,
  DEFAULT_OG_IMAGE_ALT,
  documentTitle,
} from './metadata';

describe('document metadata helpers', () => {
  it('builds Page name · Karaft Art titles', () => {
    expect(documentTitle('Home')).toBe('Home · Karaft Art');
    expect(documentTitle('Terms of use')).toBe('Terms of use · Karaft Art');
  });

  it('keeps the default OG image on the studio asset', () => {
    expect(DEFAULT_OG_IMAGE).toBe('/og-default.png');
    expect(DEFAULT_OG_IMAGE_ALT).toBe(
      'Karaft Art — handmade stoneware from Izmir, Turkey',
    );
  });
});
