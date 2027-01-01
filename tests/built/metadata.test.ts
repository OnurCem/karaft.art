import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'node-html-parser';
import { describe, expect, it } from 'vitest';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../..');
const distDir = join(repoRoot, 'dist');

const MATURE_IMAGE_MARKERS = ['synthetic-mature-cup', '9100000101'];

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

function distPathFromSiteUrl(url: string): string {
  const parsed = new URL(url);
  expect(parsed.origin).toBe('https://karaft.art');
  const pathname = decodeURIComponent(parsed.pathname);
  return join(distDir, pathname.replace(/^\//, ''));
}

function sitemapXml(): string {
  const indexPath = join(distDir, 'sitemap-index.xml');
  expect(existsSync(indexPath), 'dist/sitemap-index.xml is missing').toBe(true);
  const index = readFileSync(indexPath, 'utf8');
  const sitemapFiles = [...index.matchAll(/<loc>(https:\/\/karaft\.art\/[^<]+)<\/loc>/g)].map(
    (match) => match[1] ?? '',
  );
  const parts = [index];
  for (const loc of sitemapFiles) {
    const filePath = distPathFromSiteUrl(loc);
    if (existsSync(filePath)) {
      parts.push(readFileSync(filePath, 'utf8'));
    }
  }
  const fallback = join(distDir, 'sitemap-0.xml');
  if (existsSync(fallback)) {
    parts.push(readFileSync(fallback, 'utf8'));
  }
  return parts.join('\n');
}

describe('built metadata, sitemap, robots, and icons', () => {
  const htmlFiles = collectHtmlFiles(distDir);

  it('sets a mobile viewport with initial-scale on every page', () => {
    expect(htmlFiles.length).toBeGreaterThan(0);

    for (const filePath of htmlFiles) {
      const relativePath = relative(distDir, filePath);
      const root = parse(readFileSync(filePath, 'utf8'));
      expect(
        root.querySelector('meta[name="viewport"]')?.getAttribute('content'),
        `${relativePath} viewport`,
      ).toBe('width=device-width, initial-scale=1');
    }
  });

  it('gives every page exactly one H1 and a unique title and description', () => {
    expect(htmlFiles.length).toBeGreaterThan(0);

    const titles = new Map<string, string>();
    const descriptions = new Map<string, string>();

    for (const filePath of htmlFiles) {
      const relativePath = relative(distDir, filePath);
      const root = parse(readFileSync(filePath, 'utf8'));
      const headings = root.querySelectorAll('h1');
      expect(headings, `${relativePath} H1 count`).toHaveLength(1);

      const title = root.querySelector('title')?.text.trim() ?? '';
      const description =
        root.querySelector('meta[name="description"]')?.getAttribute('content')?.trim() ??
        '';

      expect(title.length, `${relativePath} title`).toBeGreaterThan(0);
      expect(description.length, `${relativePath} description`).toBeGreaterThan(0);
      expect(title.endsWith(' · Karaft Art'), `${relativePath} title style`).toBe(true);

      const previousTitle = titles.get(title);
      expect(previousTitle, `duplicate title "${title}" on ${relativePath}`).toBeUndefined();
      titles.set(title, relativePath);

      const previousDescription = descriptions.get(description);
      expect(
        previousDescription,
        `duplicate description on ${relativePath}`,
      ).toBeUndefined();
      descriptions.set(description, relativePath);
    }
  });

  it('emits Open Graph and Twitter tags, and every og:image file exists in dist', () => {
    for (const filePath of htmlFiles) {
      const relativePath = relative(distDir, filePath);
      const root = parse(readFileSync(filePath, 'utf8'));
      const title = root.querySelector('title')?.text.trim();
      const description = root
        .querySelector('meta[name="description"]')
        ?.getAttribute('content');

      expect(root.querySelector('meta[property="og:title"]')?.getAttribute('content')).toBe(
        title,
      );
      expect(
        root.querySelector('meta[property="og:description"]')?.getAttribute('content'),
      ).toBe(description);
      expect(root.querySelector('meta[property="og:type"]')?.getAttribute('content')).toMatch(
        /^(website|product)$/,
      );
      expect(
        root.querySelector('meta[name="twitter:card"]')?.getAttribute('content'),
      ).toBe('summary_large_image');

      const canonical = root.querySelector('link[rel="canonical"]')?.getAttribute('href');
      const ogUrl = root.querySelector('meta[property="og:url"]')?.getAttribute('content');
      if (relativePath === '404.html') {
        expect(canonical).toBeUndefined();
        expect(ogUrl).toBeUndefined();
      } else {
        expect(ogUrl).toBe(canonical);
      }

      const ogImage = root
        .querySelector('meta[property="og:image"]')
        ?.getAttribute('content');
      expect(ogImage, `${relativePath} og:image`).toMatch(/^https:\/\/karaft\.art\//);
      const imagePath = distPathFromSiteUrl(ogImage ?? '');
      expect(existsSync(imagePath), `${relativePath} missing ${ogImage}`).toBe(true);
    }
  });

  it('includes legal pages in the sitemap and omits internal pages and 404', () => {
    const sitemap = sitemapXml();
    expect(sitemap).toContain('https://karaft.art/terms/');
    expect(sitemap).toContain('https://karaft.art/privacy/');
    expect(sitemap).not.toContain('/_styleguide');
    expect(sitemap).not.toContain('/_pieces');
    expect(sitemap).not.toContain('/_sandbox');
    expect(sitemap).not.toContain('https://karaft.art/404');
  });

  it('keeps noindex on internal pages and the 404 document', () => {
    const noindexPages = [
      '404.html',
      '_styleguide/index.html',
      '_pieces/index.html',
      '_sandbox/index.html',
    ];

    for (const relativePath of noindexPages) {
      const path = join(distDir, relativePath);
      expect(existsSync(path), `${relativePath} missing from non-production build`).toBe(
        true,
      );
      const root = parse(readFileSync(path, 'utf8'));
      expect(root.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe(
        'noindex',
      );
    }
  });

  it('never uses a mature piece photo as a social preview', () => {
    const pages = [
      'index.html',
      'mugs/index.html',
      'cups/index.html',
      'plates/index.html',
      'pieces/synthetic-mature-cup/index.html',
    ];

    for (const relativePath of pages) {
      const root = parse(readFileSync(join(distDir, relativePath), 'utf8'));
      const ogImage =
        root.querySelector('meta[property="og:image"]')?.getAttribute('content') ?? '';
      expect(ogImage).toBe('https://karaft.art/og-default.png');
      for (const marker of MATURE_IMAGE_MARKERS) {
        expect(ogImage).not.toContain(marker);
      }
    }
  });

  it('uses a non-mature piece photo as the product Open Graph image', () => {
    const root = parse(
      readFileSync(join(distDir, 'pieces/speckled-latte-mug/index.html'), 'utf8'),
    );
    const ogImage =
      root.querySelector('meta[property="og:image"]')?.getAttribute('content') ?? '';
    expect(ogImage).toMatch(/^https:\/\/karaft\.art\//);
    expect(ogImage).not.toBe('https://karaft.art/og-default.png');
    expect(ogImage).not.toMatch(/synthetic-mature-cup|9100000101/);
    expect(root.querySelector('meta[property="og:type"]')?.getAttribute('content')).toBe(
      'product',
    );
  });

  it('publishes robots.txt that allows crawling and points at the sitemap index', () => {
    const robotsPath = join(distDir, 'robots.txt');
    expect(existsSync(robotsPath)).toBe(true);
    const robots = readFileSync(robotsPath, 'utf8');
    expect(robots).toMatch(/User-agent:\s*\*/);
    expect(robots).toMatch(/Allow:\s*\//);
    expect(robots).toContain('Sitemap: https://karaft.art/sitemap-index.xml');
  });

  it('publishes a valid web manifest and the generated icon set', () => {
    const manifestPath = join(distDir, 'site.webmanifest');
    expect(existsSync(manifestPath)).toBe(true);
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
      name?: string;
      short_name?: string;
      start_url?: string;
      background_color?: string;
      theme_color?: string;
      icons?: { src: string; sizes: string; type: string }[];
    };

    expect(manifest.name).toBe('Karaft Art');
    expect(manifest.short_name).toBe('Karaft Art');
    expect(manifest.start_url).toBe('/');
    expect(manifest.background_color).toBe('#FAF8F5');
    expect(manifest.theme_color).toBe('#FAF8F5');
    expect(manifest.icons?.map((icon) => icon.sizes)).toEqual(['192x192', '512x512']);

    for (const icon of manifest.icons ?? []) {
      const iconPath = join(distDir, icon.src.replace(/^\//, ''));
      expect(existsSync(iconPath), icon.src).toBe(true);
      expect(icon.type).toBe('image/png');
    }

    expect(readPngSize(join(distDir, 'favicon-16.png'))).toEqual({
      width: 16,
      height: 16,
    });
    expect(readPngSize(join(distDir, 'favicon-32.png'))).toEqual({
      width: 32,
      height: 32,
    });
    expect(readPngSize(join(distDir, 'favicon-48.png'))).toEqual({
      width: 48,
      height: 48,
    });
    expect(readPngSize(join(distDir, 'apple-touch-icon.png'))).toEqual({
      width: 180,
      height: 180,
    });
    expect(readPngSize(join(distDir, 'icon-192.png'))).toEqual({
      width: 192,
      height: 192,
    });
    expect(readPngSize(join(distDir, 'icon-512.png'))).toEqual({
      width: 512,
      height: 512,
    });
    expect(readPngSize(join(distDir, 'og-default.png'))).toEqual({
      width: 1200,
      height: 630,
    });
    expect(existsSync(join(distDir, 'favicon.svg'))).toBe(true);
    expect(existsSync(join(distDir, 'favicon.ico'))).toBe(true);

    const svg = readFileSync(join(distDir, 'favicon.svg'), 'utf8');
    expect(svg).toContain('#FAF8F5');
    expect(svg).toContain('currentColor');
    expect(svg).not.toContain('Interim typographic K');
    expect(svg).not.toMatch(/etsy|#f1641e/i);
  });

  it('links the production icon set from every built page', () => {
    for (const filePath of htmlFiles) {
      const relativePath = relative(distDir, filePath);
      const root = parse(readFileSync(filePath, 'utf8'));
      expect(
        root.querySelector('link[rel="icon"][href="/favicon.svg"]'),
        `${relativePath} favicon.svg`,
      ).toBeTruthy();
      expect(
        root.querySelector('link[rel="icon"][href="/favicon-16.png"]'),
        `${relativePath} favicon-16`,
      ).toBeTruthy();
      expect(
        root.querySelector('link[rel="icon"][href="/favicon-32.png"]'),
        `${relativePath} favicon-32`,
      ).toBeTruthy();
      expect(
        root.querySelector('link[rel="icon"][href="/favicon-48.png"]'),
        `${relativePath} favicon-48`,
      ).toBeTruthy();
      expect(
        root.querySelector('link[rel="icon"][href="/favicon.ico"]'),
        `${relativePath} favicon.ico`,
      ).toBeTruthy();
      expect(
        root.querySelector(
          'link[rel="apple-touch-icon"][href="/apple-touch-icon.png"][sizes="180x180"]',
        ),
        `${relativePath} apple-touch-icon`,
      ).toBeTruthy();
      expect(
        root.querySelector('link[rel="manifest"][href="/site.webmanifest"]'),
        `${relativePath} manifest`,
      ).toBeTruthy();
    }
  });
});
