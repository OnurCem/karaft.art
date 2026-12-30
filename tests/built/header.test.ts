import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'node-html-parser';
import { describe, expect, it } from 'vitest';
import { ETSY_SHOP_URL } from '../../src/lib/nav';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../..');
const indexHtmlPath = join(repoRoot, 'dist', 'index.html');

function readIndex() {
  return parse(readFileSync(indexHtmlPath, 'utf8'));
}

describe('built header and skip link', () => {
  it('places the skip link first and points it at main', () => {
    const root = readIndex();
    const body = root.querySelector('body');
    const skip = body?.querySelector('a.skip-link');
    const main = root.querySelector('main');

    expect(skip).toBeTruthy();
    expect(skip?.getAttribute('href')).toBe('#main');
    expect(skip?.text.trim()).toBe('Skip to main content');
    expect(main?.getAttribute('id')).toBe('main');

    const firstLink = body?.querySelector('a[href]');
    expect(firstLink?.getAttribute('class')).toContain('skip-link');
  });

  it('renders the Karaft Art home link, primary nav, and shop link', () => {
    const root = readIndex();
    const header = root.querySelector('header.site-header');
    expect(header).toBeTruthy();

    const logo = header?.querySelector('a.site-header__logo');
    expect(logo?.getAttribute('href')).toBe('/');
    expect(logo?.getAttribute('aria-label')).toBe('Karaft Art home');
    expect(logo?.text.trim()).toBe('Karaft Art');
    expect(header?.innerHTML).not.toMatch(/etsy.?logo/i);

    const desktopNav = header?.querySelector(
      'nav.site-header__desktop[aria-label="Primary"]',
    );
    const desktopLinks = desktopNav?.querySelectorAll('a') ?? [];
    expect(desktopLinks.map((link) => [link.getAttribute('href'), link.text.trim()])).toEqual([
      ['/mugs/', 'Mugs'],
      ['/cups/', 'Cups'],
      ['/plates/', 'Plates'],
      ['/studio-and-care/', 'Studio & Care'],
    ]);
    expect(desktopNav?.querySelector('[aria-current="page"]')).toBeNull();

    const shopLinks = header?.querySelectorAll(`a[href="${ETSY_SHOP_URL}"]`) ?? [];
    expect(shopLinks.length).toBeGreaterThan(0);
    for (const link of shopLinks) {
      expect(link.getAttribute('href')).toBe('https://karaftart.etsy.com');
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toBe('noopener');
      expect(link.text).toContain('Visit Etsy Shop ↗');
      expect(link.text).toContain('(opens in new tab)');
    }

    expect(root.innerHTML).not.toMatch(/www\.etsy\.com\/shop/i);
  });

  it('exposes a mobile menu toggle with aria-expanded and aria-controls', () => {
    const root = readIndex();
    const details = root.querySelector('details[data-mobile-menu]');
    const summary = details?.querySelector('summary.site-header__toggle');
    expect(details).toBeTruthy();
    expect(summary?.getAttribute('aria-controls')).toBe('mobile-menu');
    expect(summary?.getAttribute('aria-expanded')).toBe('false');
    expect(summary?.getAttribute('aria-label')).toBe('Open menu');
    expect(root.querySelector('#mobile-menu')).toBeTruthy();

    const mobileLinks = root.querySelectorAll('#mobile-menu a');
    expect(mobileLinks.map((link) => link.getAttribute('href'))).toEqual([
      '/mugs/',
      '/cups/',
      '/plates/',
      '/studio-and-care/',
      'https://karaftart.etsy.com',
    ]);
  });
});
