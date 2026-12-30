import { describe, expect, it } from 'vitest';
import { currentNavId, ETSY_SHOP_URL, NAV_ITEMS } from './nav';

describe('currentNavId', () => {
  it('marks no primary item on the home page', () => {
    expect(currentNavId('/')).toBeUndefined();
  });

  it('marks the matching collection or studio path', () => {
    expect(currentNavId('/mugs/')).toBe('mugs');
    expect(currentNavId('/cups/')).toBe('cups');
    expect(currentNavId('/plates/')).toBe('plates');
    expect(currentNavId('/studio-and-care/')).toBe('studio');
  });

  it('lets a product page pass the piece category', () => {
    expect(currentNavId('/pieces/speckled-latte-mug/', 'mugs')).toBe('mugs');
  });
});

describe('header shop link', () => {
  it('uses the exact Share & Save shop URL', () => {
    expect(ETSY_SHOP_URL).toBe('https://karaftart.etsy.com');
  });

  it('lists the four primary destinations', () => {
    expect(NAV_ITEMS.map((item) => item.href)).toEqual([
      '/mugs/',
      '/cups/',
      '/plates/',
      '/studio-and-care/',
    ]);
  });
});
