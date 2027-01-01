import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');

const BRAND_SVGS = [
  'brand/karaft-logo-charcoal.svg',
  'brand/karaft-logo-white.svg',
  'brand/karaft-mark-charcoal.svg',
  'brand/karaft-mark-small-charcoal.svg',
  'brand/favicon.svg',
] as const;

const ETSY_BRANDING =
  /etsy|etsystatic|#f1641e|#F1641E|#d5641c|#D5641C|etsy orange/i;

function readPngSize(path: string): { width: number; height: number } {
  const data = readFileSync(path);
  expect(data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))).toBe(
    true,
  );
  return {
    width: data.readUInt32BE(16),
    height: data.readUInt32BE(20),
  };
}

describe('production brand sources', () => {
  it.each(BRAND_SVGS)('%s uses Karaft Art tokens and no Etsy branding', (relativePath) => {
    const svg = readFileSync(join(repoRoot, relativePath), 'utf8');
    expect(svg).toContain('currentColor');
    expect(svg).not.toMatch(ETSY_BRANDING);
    expect(svg).not.toMatch(/interim/i);
  });

  it('keeps the charcoal logo on currentColor for CSS fill', () => {
    const svg = readFileSync(join(repoRoot, 'brand/karaft-logo-charcoal.svg'), 'utf8');
    expect(svg).toContain('viewBox="0 0 913.64 510.67"');
    expect(svg).toContain('color="#1F1D1A"');
    expect(svg).toContain('fill="currentColor"');
    expect(
      readFileSync(join(repoRoot, 'src/assets/brand/karaft-logo-charcoal.svg'), 'utf8'),
    ).toBe(svg);
  });

  it('keeps the white reverse for dark surfaces only', () => {
    const svg = readFileSync(join(repoRoot, 'brand/karaft-logo-white.svg'), 'utf8');
    expect(svg).toContain('color="#FFFFFF"');
    expect(svg).toContain('fill="currentColor"');
    expect(
      readFileSync(join(repoRoot, 'src/assets/brand/karaft-logo-white.svg'), 'utf8'),
    ).toBe(svg);
  });

  it('publishes the production favicon tile and default OG image', () => {
    const favicon = readFileSync(join(repoRoot, 'brand/favicon.svg'), 'utf8');
    expect(favicon).toContain('#FAF8F5');
    expect(favicon).toContain('#1F1D1A');
    expect(favicon).not.toContain('Interim typographic K');

    expect(existsSync(join(repoRoot, 'brand/og-default.svg'))).toBe(false);
    expect(readPngSize(join(repoRoot, 'brand/og-default.png'))).toEqual({
      width: 1200,
      height: 630,
    });
    expect(readPngSize(join(repoRoot, 'public/og-default.png'))).toEqual({
      width: 1200,
      height: 630,
    });
  });

  it('keeps the published icon set at the production sizes', () => {
    expect(readPngSize(join(repoRoot, 'public/favicon-16.png'))).toEqual({
      width: 16,
      height: 16,
    });
    expect(readPngSize(join(repoRoot, 'public/favicon-32.png'))).toEqual({
      width: 32,
      height: 32,
    });
    expect(readPngSize(join(repoRoot, 'public/favicon-48.png'))).toEqual({
      width: 48,
      height: 48,
    });
    expect(readPngSize(join(repoRoot, 'public/apple-touch-icon.png'))).toEqual({
      width: 180,
      height: 180,
    });
    expect(readPngSize(join(repoRoot, 'public/icon-192.png'))).toEqual({
      width: 192,
      height: 192,
    });
    expect(readPngSize(join(repoRoot, 'public/icon-512.png'))).toEqual({
      width: 512,
      height: 512,
    });
  });
});
