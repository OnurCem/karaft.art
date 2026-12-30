import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');

const BRAND_SOURCES = ['brand/favicon.svg', 'brand/og-default.svg'] as const;

const ETSY_BRANDING =
  /etsy|etsystatic|#f1641e|#F1641E|#d5641c|#D5641C|etsy orange/i;

describe('interim brand SVG sources', () => {
  it.each(BRAND_SOURCES)('%s uses Karaft Art tokens and no Etsy branding', (relativePath) => {
    const svg = readFileSync(join(repoRoot, relativePath), 'utf8');
    expect(svg).toContain('#FAF8F5');
    expect(svg).toContain('#1F1D1A');
    expect(svg).not.toMatch(ETSY_BRANDING);
  });

  it('documents the favicon as an interim K mark', () => {
    const svg = readFileSync(join(repoRoot, 'brand/favicon.svg'), 'utf8');
    expect(svg).toContain('Interim typographic K');
    expect(svg).toContain('Karaft Art');
  });

  it('documents the default OG image as an interim wordmark', () => {
    const svg = readFileSync(join(repoRoot, 'brand/og-default.svg'), 'utf8');
    expect(svg).toContain('Interim wordmark OG image');
    expect(svg).toContain('Karaft Art');
    expect(svg).toContain('Handmade ceramics from Izmir, Turkey.');
    expect(svg).not.toMatch(/stoneware/i);
    expect(svg).toContain('karaft.art');
    expect(svg).toContain('width="1200"');
    expect(svg).toContain('height="630"');
  });
});
