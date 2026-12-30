import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  NOT_FOUND_COLLECTION_LINKS,
  NOT_FOUND_DOCUMENT_TITLE,
  NOT_FOUND_HEADING,
  NOT_FOUND_HOME_HREF,
  NOT_FOUND_LEDE,
  NOT_FOUND_META_DESCRIPTION,
  NOT_FOUND_SHOP_HREF,
  notFoundCopyFields,
} from './not-found';
import { ETSY_SHOP_URL } from './site';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../..');

describe('404 page copy', () => {
  it('uses the design-board heading and short recovery copy', () => {
    expect(NOT_FOUND_HEADING).toBe("This piece isn't here");
    expect(NOT_FOUND_DOCUMENT_TITLE).toBe('Page not found — Karaft Art');
    expect(NOT_FOUND_META_DESCRIPTION).toBe(
      'This page is not on the Karaft Art site.',
    );
    expect(NOT_FOUND_LEDE).toContain('collection');
  });

  it('links to the three collections, home, and the Share & Save shop URL', () => {
    expect(NOT_FOUND_COLLECTION_LINKS.map((link) => link.href)).toEqual([
      '/mugs/',
      '/cups/',
      '/plates/',
    ]);
    expect(NOT_FOUND_HOME_HREF).toBe('/');
    expect(NOT_FOUND_SHOP_HREF).toBe(ETSY_SHOP_URL);
    expect(NOT_FOUND_SHOP_HREF).toBe('https://karaftart.etsy.com');
    expect(NOT_FOUND_SHOP_HREF).not.toMatch(/[?#]/);
  });

  it('keeps product-claim wording out of the 404 copy', () => {
    const copy = notFoundCopyFields().join('\n').toLowerCase();
    for (const phrase of [
      'food safe',
      'food-safe',
      'dishwasher',
      'microwave',
      'lead-free',
      'in stock',
    ]) {
      expect(copy, phrase).not.toContain(phrase);
    }
  });

  it('does not load catalog pieces, so an empty catalog cannot break the page', () => {
    const source = readFileSync(join(repoRoot, 'src/pages/404.astro'), 'utf8');
    expect(source).not.toMatch(/getCollection|loadHomePage|loadCollectionPage/);
    expect(source).not.toMatch(/pieces\//);
    expect(source).toContain('canonical={false}');
    expect(source).toContain('noindex');
  });
});
