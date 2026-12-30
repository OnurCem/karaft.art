import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const stylesDir = dirname(fileURLToPath(import.meta.url));
const tokensCss = readFileSync(join(stylesDir, 'tokens.css'), 'utf8');
const globalCss = readFileSync(join(stylesDir, 'global.css'), 'utf8');
const homePage = readFileSync(join(stylesDir, '../pages/index.astro'), 'utf8');
const baseLayout = readFileSync(
  join(stylesDir, '../layouts/BaseLayout.astro'),
  'utf8',
);

function parseCustomProperties(css: string): Map<string, string> {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rootMatch = withoutComments.match(/:root\s*\{([\s\S]*?)\}/);
  if (!rootMatch) {
    throw new Error('tokens.css is missing a :root block');
  }

  const tokens = new Map<string, string>();
  const declaration = /(--[a-z0-9-]+)\s*:\s*([^;]+);/gi;
  for (const match of rootMatch[1].matchAll(declaration)) {
    tokens.set(match[1], match[2].trim());
  }
  return tokens;
}

const tokens = parseCustomProperties(tokensCss);

const colorTokens = {
  '--color-bg': '#FAF8F5',
  '--color-surface': '#F2EDE4',
  '--color-text': '#1F1D1A',
  '--color-muted': '#6B655E',
  '--color-accent': '#A8553A',
  '--color-accent-hover': '#8E442C',
  '--color-on-accent': '#FFFFFF',
  '--color-border': '#E4DDD3',
  '--color-stock-text': '#4F6047',
  '--color-stock-bg': '#E8ECE2',
} as const;

const spacingTokens = {
  '--space-1': '4px',
  '--space-2': '8px',
  '--space-3': '12px',
  '--space-4': '16px',
  '--space-5': '20px',
  '--space-6': '24px',
  '--space-7': '32px',
  '--space-8': '48px',
  '--space-9': '64px',
  '--space-10': '72px',
  '--space-11': '96px',
  '--gutter-mobile': '20px',
  '--gutter-desktop': '72px',
  '--gap-mobile': '16px',
  '--gap-desktop': '24px',
} as const;

const typeTokens = {
  '--font-serif': '"Baskerville", Georgia, serif',
  '--font-sans':
    '"Avenir Next", system-ui, -apple-system, BlinkMacSystemFont, sans-serif',
  '--text-display': 'clamp(3.25rem, 6vw, 5.75rem)',
  '--leading-display': 'clamp(3.125rem, 5.6vw, 5.625rem)',
  '--text-page-title': 'clamp(2.6875rem, 0.4rem + 4.8vw, 4.875rem)',
  '--leading-page-title': 'clamp(2.75rem, 0.4rem + 5vw, 5rem)',
  '--text-section-title': 'clamp(2.4375rem, 0.5rem + 3.6vw, 3.75rem)',
  '--leading-section-title': 'clamp(2.625rem, 0.5rem + 3.8vw, 4rem)',
  '--text-card-title': 'clamp(1.4375rem, 0.7rem + 1.5vw, 1.875rem)',
  '--leading-card-title': 'clamp(1.5625rem, 0.75rem + 1.6vw, 2.125rem)',
  '--text-body': 'clamp(1rem, 0.9rem + 0.4vw, 1.25rem)',
  '--leading-body': 'clamp(1.5rem, 1.35rem + 0.4vw, 1.875rem)',
  '--text-label': 'clamp(0.75rem, 0.65rem + 0.3vw, 0.9375rem)',
  '--leading-label': 'clamp(1.125rem, 1rem + 0.3vw, 1.375rem)',
} as const;

describe('design tokens', () => {
  it('defines every colour token from the design spec, including accent hover', () => {
    for (const [name, value] of Object.entries(colorTokens)) {
      expect(tokens.get(name), name).toBe(value);
    }
    expect(tokens.get('--color-accent-hover')).toBe('#8E442C');
  });

  it('defines every spacing token from the design spec', () => {
    for (const [name, value] of Object.entries(spacingTokens)) {
      expect(tokens.get(name), name).toBe(value);
    }
  });

  it('defines every type token from the design spec', () => {
    for (const [name, value] of Object.entries(typeTokens)) {
      expect(tokens.get(name), name).toBe(value);
    }
  });

  it('uses clamp() for the fluid type scale, gutters, and gaps', () => {
    expect(tokens.get('--gutter')).toMatch(/^clamp\(/);
    expect(tokens.get('--gap')).toMatch(/^clamp\(/);
    for (const name of Object.keys(typeTokens)) {
      if (name.startsWith('--text-') || name.startsWith('--leading-')) {
        expect(tokens.get(name), name).toMatch(/^clamp\(/);
      }
    }
  });

  it('sets the media aspect token to 3 / 2', () => {
    expect(tokens.get('--media-aspect')).toBe('3 / 2');
  });
});

describe('global styles', () => {
  it('imports tokens and applies reset, focus, hit area, and reduced-motion rules', () => {
    expect(globalCss).toContain('@import "./tokens.css"');
    expect(globalCss).toContain(':focus-visible');
    expect(globalCss).toContain('prefers-reduced-motion');
    expect(globalCss).toContain('--hit-area-min');
    expect(globalCss).toContain('--gutter');
    expect(globalCss).toContain('--gap');
    expect(globalCss).toContain('box-sizing: border-box');
  });

  it('makes standalone links honor a 44 px hit area and keeps running-text links inline', () => {
    expect(globalCss).toMatch(
      /:where\(a\[href\]\)\s*\{[^}]*display:\s*inline-flex;[^}]*align-items:\s*center;/,
    );
    expect(globalCss).toMatch(
      /:where\(p, blockquote\) :where\(a\[href\]\)[\s\S]*display:\s*inline;/,
    );
    expect(globalCss).toMatch(/\.prose :where\(li a\[href\]\)/);
    expect(globalCss).not.toMatch(/:where\(article, \.prose\)/);
    expect(globalCss).toMatch(
      /:where\(nav\) :where\(a\[href\]\)[\s\S]*min-block-size:\s*var\(--hit-area-min\)/,
    );
    expect(globalCss).toContain('--hit-area-min');
    expect(tokens.get('--hit-area-min')).toBe('44px');
  });

  it('is imported by the base layout used on the home page', () => {
    expect(baseLayout).toContain("import '../styles/global.css'");
    expect(homePage).toContain("import BaseLayout from '../layouts/BaseLayout.astro'");
  });

  it('defines the darker-rust small-accent utility', () => {
    expect(globalCss).toMatch(
      /\.small-accent\s*\{[^}]*color:\s*var\(--color-accent-hover\)/,
    );
  });

  it('defines a shared media frame that contains images and video on the surface color', () => {
    expect(globalCss).toMatch(
      /\.media-frame\s*\{[^}]*aspect-ratio:\s*var\(--media-aspect\);[^}]*background:\s*var\(--color-surface\);/,
    );
    expect(globalCss).toMatch(
      /\.media-frame\s+:is\(img,\s*video\)\s*\{[^}]*inline-size:\s*100%;[^}]*block-size:\s*100%;[^}]*object-fit:\s*contain;[^}]*object-position:\s*center;/,
    );
  });
});
