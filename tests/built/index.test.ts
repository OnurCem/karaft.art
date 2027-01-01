import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'node-html-parser';
import { describe, expect, it } from 'vitest';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../..');
const distDir = join(repoRoot, 'dist');
const indexHtmlPath = join(distDir, 'index.html');

function readIndexHtml(): string {
  return readFileSync(indexHtmlPath, 'utf8');
}

describe('built index page', () => {
  it('exists in the production build', () => {
    expect(existsSync(indexHtmlPath)).toBe(true);
  });

  it('has unique document metadata, a production canonical, and Open Graph tags', () => {
    const html = readIndexHtml();
    const root = parse(html);

    const titles = root.querySelectorAll('title');
    expect(titles).toHaveLength(1);
    expect(titles[0]?.text.trim().length).toBeGreaterThan(0);

    const description = root.querySelector('meta[name="description"]');
    expect(description?.getAttribute('content')?.trim().length).toBeGreaterThan(
      0,
    );

    const canonical = root.querySelector('link[rel="canonical"]');
    const canonicalHref = canonical?.getAttribute('href') ?? '';
    expect(canonicalHref.startsWith('https://karaft.art/')).toBe(true);
    expect(canonicalHref.endsWith('/')).toBe(true);
    expect(canonicalHref).toBe('https://karaft.art/');

    expect(root.querySelector('meta[property="og:title"]')?.getAttribute('content')).toBe(
      titles[0]?.text.trim(),
    );
    expect(
      root.querySelector('meta[property="og:description"]')?.getAttribute('content'),
    ).toBe(description?.getAttribute('content'));

    const ogImage = root
      .querySelector('meta[property="og:image"]')
      ?.getAttribute('content');
    expect(ogImage).toMatch(/^https:\/\/karaft\.art\//);
    expect(ogImage).toBe('https://karaft.art/og-default.png');
    expect(existsSync(join(distDir, 'og-default.png'))).toBe(true);
  });

  it('emits valid JSON in every application/ld+json script', () => {
    const root = parse(readIndexHtml());
    const scripts = root.querySelectorAll('script[type="application/ld+json"]');

    expect(scripts.length).toBeGreaterThan(0);
    for (const script of scripts) {
      expect(script.innerHTML).not.toContain('<');
      expect(() => JSON.parse(script.innerHTML)).not.toThrow();
      const parsed: unknown = JSON.parse(script.innerHTML);
      expect(parsed).toEqual(expect.any(Object));
    }
  });

  it('uses Karaft Art favicons and does not load analytics or third-party scripts', () => {
    const html = readIndexHtml();
    const root = parse(html);

    expect(root.querySelector('link[rel="icon"][href="/favicon.svg"]')).toBeTruthy();
    expect(root.querySelector('link[rel="icon"][href="/favicon-16.png"]')).toBeTruthy();
    expect(root.querySelector('link[rel="icon"][href="/favicon-32.png"]')).toBeTruthy();
    expect(root.querySelector('link[rel="icon"][href="/favicon-48.png"]')).toBeTruthy();
    expect(root.querySelector('link[rel="icon"][href="/favicon.ico"]')).toBeTruthy();
    expect(
      root.querySelector(
        'link[rel="apple-touch-icon"][href="/apple-touch-icon.png"][sizes="180x180"]',
      ),
    ).toBeTruthy();
    expect(root.querySelector('link[rel="manifest"][href="/site.webmanifest"]')).toBeTruthy();
    expect(
      root.querySelector('meta[name="twitter:card"]')?.getAttribute('content'),
    ).toBe('summary_large_image');

    const svg = readFileSync(join(distDir, 'favicon.svg'), 'utf8');
    expect(svg).toContain('#1F1D1A');
    expect(svg).toContain('#FAF8F5');
    expect(svg).toContain('currentColor');
    expect(svg).not.toContain('Interim typographic K');
    expect(svg).not.toMatch(/etsy/i);
    expect(svg).not.toMatch(/#f1641e/i);

    const externalScripts = root
      .querySelectorAll('script[src]')
      .map((script) => script.getAttribute('src') ?? '');
    expect(externalScripts).toEqual([]);
    expect(html).not.toMatch(
      /googletagmanager|google-analytics|facebook\.net|hotjar|segment\.com/i,
    );
  });
});
