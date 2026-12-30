import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'node-html-parser';
import { describe, expect, it } from 'vitest';
import {
  NOT_FOUND_COLLECTION_LINKS,
  NOT_FOUND_DOCUMENT_TITLE,
  NOT_FOUND_HEADING,
  NOT_FOUND_HOME_HREF,
  NOT_FOUND_SHOP_HREF,
} from '../../src/lib/not-found';
import { ETSY_SHOP_URL, ETSY_TRADEMARK_NOTICE } from '../../src/lib/site';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../..');
const distDir = join(repoRoot, 'dist');
const notFoundHtmlPath = join(distDir, '404.html');

function readNotFound() {
  expect(
    existsSync(notFoundHtmlPath),
    'dist/404.html is missing; run npm run build',
  ).toBe(true);
  const html = readFileSync(notFoundHtmlPath, 'utf8');
  return { html, root: parse(html) };
}

function etsyLinks(root: ReturnType<typeof parse>) {
  return root.querySelectorAll('a[href]').filter((link) => {
    const href = link.getAttribute('href') ?? '';
    return /etsy\.com/i.test(href);
  });
}

describe('built 404 page', () => {
  it('exists as dist/404.html with one H1 and noindex', () => {
    const { root } = readNotFound();

    expect(root.querySelectorAll('h1')).toHaveLength(1);
    expect(root.querySelector('h1')?.text.trim()).toBe(NOT_FOUND_HEADING);
    expect(root.querySelector('title')?.text.trim()).toBe(
      NOT_FOUND_DOCUMENT_TITLE,
    );

    const robots = root.querySelector('meta[name="robots"]');
    expect(robots?.getAttribute('content')).toBe('noindex');
  });

  it('omits a canonical tag that points at the 404 itself', () => {
    const { html, root } = readNotFound();
    const canonical = root.querySelector('link[rel="canonical"]');
    const canonicalHref = canonical?.getAttribute('href') ?? '';

    expect(canonical).toBeNull();
    expect(canonicalHref).not.toMatch(/\/404\/?$/);
    expect(html).not.toMatch(/rel=["']canonical["']/i);
    expect(root.querySelector('meta[property="og:url"]')).toBeNull();
  });

  it('links to the collections, home, and the exact Etsy shop URL', () => {
    const { root } = readNotFound();
    const main = root.querySelector('main');

    for (const link of NOT_FOUND_COLLECTION_LINKS) {
      expect(
        main?.querySelector(`a[href="${link.href}"]`),
        `missing ${link.href}`,
      ).toBeTruthy();
    }
    expect(main?.querySelector(`a[href="${NOT_FOUND_HOME_HREF}"]`)).toBeTruthy();
    expect(main?.querySelector(`a[href="${NOT_FOUND_SHOP_HREF}"]`)).toBeTruthy();
  });

  it('keeps every Etsy link on https://karaftart.etsy.com with new-tab attributes', () => {
    const { html, root } = readNotFound();
    const links = etsyLinks(root);
    expect(links.length).toBeGreaterThan(0);

    for (const link of links) {
      const href = link.getAttribute('href') ?? '';
      expect(href).toBe(ETSY_SHOP_URL);
      expect(href).toBe('https://karaftart.etsy.com');
      expect(href).not.toMatch(/www\.etsy\.com/i);
      expect(href).not.toMatch(/[?#]/);
      expect(href.endsWith('?')).toBe(false);
      expect(href.endsWith('#')).toBe(false);

      const url = new URL(href);
      expect(url.protocol).toBe('https:');
      expect(url.hostname).toBe('karaftart.etsy.com');
      expect(url.pathname === '/' || url.pathname === '').toBe(true);
      expect(url.search).toBe('');
      expect(url.hash).toBe('');

      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toBe('noopener');
      expect(link.text).toContain('(opens in new tab)');
    }

    expect(html).not.toMatch(/www\.etsy\.com\/shop/i);
  });

  it('uses the shared header and footer with the trademark notice and legal links', () => {
    const { root } = readNotFound();
    const header = root.querySelector('header.site-header');
    const footer = root.querySelector('footer.site-footer');

    expect(header, '404 is missing the shared header').toBeTruthy();
    expect(
      header?.querySelector('a[aria-label="Karaft Art home"]'),
    ).toBeTruthy();
    expect(header?.querySelector('nav[aria-label="Primary"]')).toBeTruthy();

    expect(footer, '404 is missing the shared footer').toBeTruthy();
    const notice = footer?.querySelector('[data-etsy-trademark-notice]');
    expect(notice?.tagName).toBe('P');
    expect(notice?.text.trim()).toBe(ETSY_TRADEMARK_NOTICE);
    expect(
      footer?.querySelector('nav[aria-label="Legal"] a[href="/terms/"]')?.text.trim(),
    ).toBe('Terms');
    expect(
      footer
        ?.querySelector('nav[aria-label="Legal"] a[href="/privacy/"]')
        ?.text.trim(),
    ).toBe('Privacy');
  });

  it('does not depend on a catalog piece', () => {
    const { root } = readNotFound();
    expect(root.querySelector('[data-product-card]')).toBeNull();
    expect(root.querySelector('[data-piece-slug]')).toBeNull();
    expect(root.querySelector('[data-collection-card]')).toBeNull();
  });

  it('is excluded from the sitemap', () => {
    const sitemapIndex = readFileSync(join(distDir, 'sitemap-index.xml'), 'utf8');
    const sitemap = readFileSync(join(distDir, 'sitemap-0.xml'), 'utf8');
    expect(sitemapIndex).not.toMatch(/\/404/);
    expect(sitemap).not.toMatch(/\/404/);
    expect(sitemap).toContain('https://karaft.art/');
    expect(sitemap).toContain('https://karaft.art/mugs/');
  });
});
