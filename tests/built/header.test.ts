import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'node-html-parser';
import { describe, expect, it } from 'vitest';
import { ETSY_SHOP_URL } from '../../src/lib/nav';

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

describe('built header and skip link', () => {
  const htmlFiles = collectHtmlFiles(distDir);

  it('builds the home page and 404', () => {
    expect(htmlFiles.some((file) => file.endsWith('index.html'))).toBe(true);
    expect(htmlFiles.some((file) => file.endsWith('404.html'))).toBe(true);
  });

  it('places the skip link first and points it at main on every page', () => {
    expect(htmlFiles.length).toBeGreaterThan(0);

    for (const file of htmlFiles) {
      const page = relative(distDir, file);
      const root = parse(readFileSync(file, 'utf8'));
      const body = root.querySelector('body');
      const skip = body?.querySelector('a.skip-link');
      const main = root.querySelector('main');

      expect(skip, `${page} is missing the skip link`).toBeTruthy();
      expect(skip?.getAttribute('href')).toBe('#main');
      expect(skip?.text.trim()).toBe('Skip to main content');
      expect(main?.getAttribute('id')).toBe('main');

      const firstLink = body?.querySelector('a[href]');
      expect(firstLink?.getAttribute('class'), page).toContain('skip-link');
    }
  });

  it('renders the header, primary nav, and shop link on every page', () => {
    expect(htmlFiles.length).toBeGreaterThan(0);

    for (const file of htmlFiles) {
      const page = relative(distDir, file);
      const root = parse(readFileSync(file, 'utf8'));
      const header = root.querySelector('header.site-header');
      expect(header, `${page} is missing the header`).toBeTruthy();

      const logo = header?.querySelector('a.site-header__logo');
      expect(logo?.getAttribute('href')).toBe('/');
      expect(logo?.getAttribute('aria-label')).toBe('Karaft Art home');
      const logoSvg = logo?.querySelector('svg');
      expect(logoSvg, `${page} header logo is missing the inline SVG`).toBeTruthy();
      expect(logoSvg?.getAttribute('aria-hidden')).toBe('true');
      expect(logoSvg?.getAttribute('viewBox')).toBe('0 0 913.64 510.67');
      expect(logo?.innerHTML).toContain('fill="currentColor"');
      expect(logo?.text.trim()).toBe('');
      expect(header?.innerHTML).not.toMatch(/etsy.?logo/i);
      expect(header?.innerHTML).not.toMatch(/>\s*Karaft Art\s*</);

      const desktopNav = header?.querySelector(
        'nav.site-header__desktop[aria-label="Primary"]',
      );
      const desktopLinks = desktopNav?.querySelectorAll('a') ?? [];
      expect(
        desktopLinks.map((link) => [link.getAttribute('href'), link.text.trim()]),
      ).toEqual([
        ['/mugs/', 'Mugs'],
        ['/cups/', 'Cups'],
        ['/plates/', 'Plates'],
        ['/studio-and-care/', 'Studio & Care'],
      ]);

      const shopLinks = header?.querySelectorAll('a[href*="etsy.com"]') ?? [];
      expect(shopLinks.length, `${page} is missing header Etsy links`).toBe(2);
      for (const link of shopLinks) {
        expect(link.getAttribute('href')).toBe(ETSY_SHOP_URL);
        expect(link.getAttribute('href')).toBe('https://karaftart.etsy.com');
        expect(link.getAttribute('target')).toBe('_blank');
        expect(link.getAttribute('rel')).toBe('noopener');
        expect(link.text).toContain('Visit Etsy Shop ↗');
        expect(link.text).toContain('(opens in new tab)');
      }

      expect(root.innerHTML).not.toMatch(/www\.etsy\.com\/shop/i);

      const details = header?.querySelector('details[data-mobile-menu]');
      const summary = details?.querySelector('summary.site-header__toggle');
      expect(details).toBeTruthy();
      expect(summary?.getAttribute('aria-controls')).toBe('mobile-menu');
      expect(summary?.getAttribute('aria-expanded')).toBe('false');
      expect(summary?.getAttribute('aria-label')).toBe('Open menu');

      const mobileLinks = header?.querySelectorAll('#mobile-menu a') ?? [];
      expect(mobileLinks.map((link) => link.getAttribute('href'))).toEqual([
        '/mugs/',
        '/cups/',
        '/plates/',
        '/studio-and-care/',
        'https://karaftart.etsy.com',
      ]);
    }
  });
});
