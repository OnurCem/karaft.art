import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { decorativeBrandLogoSvg } from './brand-logo';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../..');

describe('decorativeBrandLogoSvg', () => {
  it('hides the charcoal logo from assistive technology and keeps currentColor', () => {
    const source = readFileSync(
      join(repoRoot, 'src/assets/brand/karaft-logo-charcoal.svg'),
      'utf8',
    );
    const svg = decorativeBrandLogoSvg(source);

    expect(svg).toContain('aria-hidden="true"');
    expect(svg).toContain('focusable="false"');
    expect(svg).toContain('fill="currentColor"');
    expect(svg).not.toContain('role="img"');
    expect(svg).not.toContain('aria-label=');
    expect(svg).not.toContain('<title>');
    expect(svg).not.toMatch(/etsy|#f1641e/i);
  });

  it('rejects a logo that does not fill with currentColor', () => {
    expect(() =>
      decorativeBrandLogoSvg('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
    ).toThrow(/currentColor/);
  });
});
