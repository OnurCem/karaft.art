import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'node-html-parser';
import { describe, expect, it } from 'vitest';
import { ETSY_SHOP_URL, ETSY_TRADEMARK_NOTICE } from '../../src/lib/site';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../..');
const distDir = join(repoRoot, 'dist');

function collectHtmlFiles(directory: string): string[] {
  const files: string[] = [];

  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectHtmlFiles(path));
      continue;
    }
    if (entry.name.endsWith('.html')) {
      files.push(path);
    }
  }

  return files.sort();
}

function collectCss(directory: string): string {
  const entries = readdirSync(directory, { withFileTypes: true });
  return entries
    .map((entry) => {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        return collectCss(path);
      }
      return entry.name.endsWith('.css') ? readFileSync(path, 'utf8') : '';
    })
    .join('\n');
}

function fontSizePx(value: string): number | null {
  const trimmed = value.trim();
  const px = trimmed.match(/^(-?[\d.]+)px$/);
  if (px) {
    return Number(px[1]);
  }
  const rem = trimmed.match(/^(-?[\d.]+)rem$/);
  if (rem) {
    return Number(rem[1]) * 16;
  }
  return null;
}

describe('built footer', () => {
  const htmlFiles = collectHtmlFiles(distDir);
  const css = `${collectCss(distDir)}\n${htmlFiles
    .map((file) => readFileSync(file, 'utf8'))
    .join('\n')}`;

  it('builds at least the home page and 404', () => {
    expect(htmlFiles.length).toBeGreaterThan(0);
    expect(htmlFiles.some((file) => file.endsWith('index.html'))).toBe(true);
    expect(htmlFiles.some((file) => file.endsWith('404.html'))).toBe(true);
  });

  it('shows the exact Etsy trademark sentence as its own footer paragraph on every page', () => {
    expect(htmlFiles.length).toBeGreaterThan(0);

    for (const file of htmlFiles) {
      const html = readFileSync(file, 'utf8');
      const root = parse(html);
      const footer = root.querySelector('footer');
      const page = relative(distDir, file);

      expect(footer, `${page} is missing a footer`).toBeTruthy();

      const notice = footer?.querySelector('[data-etsy-trademark-notice]');
      expect(notice, `${page} is missing the trademark notice`).toBeTruthy();
      expect(notice?.tagName).toBe('P');
      expect(notice?.text.trim()).toBe(ETSY_TRADEMARK_NOTICE);
      expect(notice?.hasAttribute('hidden')).toBe(false);
      expect(notice?.getAttribute('aria-hidden')).not.toBe('true');

      const bottom = footer?.querySelector('.site-footer__bottom');
      expect(bottom, `${page} is missing the footer bottom line`).toBeTruthy();

      const footerHtml = footer?.innerHTML ?? '';
      const noticeIndex = footerHtml.indexOf('data-etsy-trademark-notice');
      const bottomIndex = footerHtml.indexOf('site-footer__bottom');
      expect(noticeIndex).toBeGreaterThan(-1);
      expect(bottomIndex).toBeGreaterThan(noticeIndex);

      const terms = footer?.querySelector('nav[aria-label="Legal"] a[href="/terms/"]');
      const privacy = footer?.querySelector(
        'nav[aria-label="Legal"] a[href="/privacy/"]',
      );
      expect(terms?.text.trim()).toBe('Terms');
      expect(privacy?.text.trim()).toBe('Privacy');

      const footerLogo = footer?.querySelector('a.site-footer__logo');
      expect(footerLogo?.getAttribute('href')).toBe('/');
      expect(footerLogo?.getAttribute('aria-label')).toBe('Karaft Art home');
      expect(footerLogo?.querySelector('svg[aria-hidden="true"]')).toBeTruthy();
      expect(footerLogo?.innerHTML).toContain('fill="currentColor"');

      const shopLinks = footer?.querySelectorAll(`a[href="${ETSY_SHOP_URL}"]`) ?? [];
      expect(shopLinks.length).toBeGreaterThan(0);
      for (const link of footer?.querySelectorAll('a[href*="etsy.com"]') ?? []) {
        expect(link.getAttribute('href')).toBe(ETSY_SHOP_URL);
      }

      expect(html).not.toMatch(/www\.etsy\.com\/shop/i);
      expect(html).not.toMatch(/etsy.?logo/i);
    }
  });

  it('renders the notice at 16px / 24px in charcoal on the clay surface', () => {
    expect(css).toMatch(
      /\.site-footer(?:\[data-astro-cid-[^\]]+\])?\{[^}]*background-color:\s*var\(--color-surface\)/,
    );
    expect(css).toMatch(
      /\.site-footer__notice(?:\[data-astro-cid-[^\]]+\])?\{[^}]*color:\s*var\(--color-text\)/,
    );
    expect(css).toMatch(
      /\.site-footer__notice(?:\[data-astro-cid-[^\]]+\])?\{[^}]*font-family:\s*var\(--font-sans\)/,
    );
    expect(css).toMatch(
      /\.site-footer__notice(?:\[data-astro-cid-[^\]]+\])?\{[^}]*font-size:\s*16px/,
    );
    expect(css).toMatch(
      /\.site-footer__notice(?:\[data-astro-cid-[^\]]+\])?\{[^}]*line-height:\s*24px/,
    );
    expect(css.toLowerCase()).toContain('--color-text:#1f1d1a');
    expect(css.toLowerCase()).toContain('--color-surface:#f2ede4');
    expect(css).not.toMatch(
      /\.site-footer__notice(?:\[data-astro-cid-[^\]]+\])?\{[^}]*opacity:\s*0/,
    );
    expect(css).not.toMatch(
      /\.site-footer__notice(?:\[data-astro-cid-[^\]]+\])?\{[^}]*color:\s*var\(--color-muted\)/,
    );
  });

  it('keeps the notice at least as large as the other footer text', () => {
    const noticeSize = 16;
    const footerTextRules = [
      ...css.matchAll(
        /\.site-footer__(?:tagline|list a|studio|legal a|label)(?:\[data-astro-cid-[^\]]+\])?\{[^}]*font-size:\s*([^;}{]+)/g,
      ),
    ];

    expect(footerTextRules.length).toBeGreaterThan(0);
    for (const match of footerTextRules) {
      const size = fontSizePx(match[1] ?? '');
      expect(size, match[0]).not.toBeNull();
      expect(size ?? 0).toBeLessThanOrEqual(noticeSize);
    }
  });
});
