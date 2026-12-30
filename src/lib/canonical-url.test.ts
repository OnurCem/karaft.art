import { describe, expect, it } from 'vitest';
import { absoluteSiteUrl, canonicalUrl } from './canonical-url';

describe('canonicalUrl', () => {
  it('builds the home canonical on https://karaft.art/ with a trailing slash', () => {
    expect(canonicalUrl('/')).toBe('https://karaft.art/');
    expect(canonicalUrl('', 'https://karaft.art')).toBe('https://karaft.art/');
  });

  it('adds a trailing slash to nested paths', () => {
    expect(canonicalUrl('/mugs')).toBe('https://karaft.art/mugs/');
    expect(canonicalUrl('/mugs/')).toBe('https://karaft.art/mugs/');
  });
});

describe('absoluteSiteUrl', () => {
  it('resolves a site-relative OG image against the production origin', () => {
    expect(absoluteSiteUrl('/og-default.png')).toBe(
      'https://karaft.art/og-default.png',
    );
  });

  it('leaves an absolute URL unchanged', () => {
    expect(absoluteSiteUrl('https://karaft.art/custom.png')).toBe(
      'https://karaft.art/custom.png',
    );
  });
});
