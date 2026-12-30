import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'node-html-parser';
import { describe, expect, it } from 'vitest';
import { ETSY_SHOP_URL, ETSY_TRADEMARK_NOTICE } from '../../src/lib/site';
import {
  STUDIO_BREADCRUMB,
  STUDIO_CARE_COLUMNS,
  STUDIO_DOCUMENT_TITLE,
  STUDIO_HEADING,
  STUDIO_HERO_IMAGE_ALT,
  STUDIO_NARRATIVE,
  STUDIO_PAGE_PATH,
} from '../../src/lib/studio';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../..');
const distDir = join(repoRoot, 'dist');
const studioHtmlPath = join(distDir, 'studio-and-care', 'index.html');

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

function readStudio() {
  expect(
    existsSync(studioHtmlPath),
    'dist/studio-and-care/index.html is missing; run npm run build',
  ).toBe(true);
  const html = readFileSync(studioHtmlPath, 'utf8');
  return { html, root: parse(html) };
}

function etsyLinks(root: ReturnType<typeof parse>) {
  return root.querySelectorAll('a[href]').filter((link) => {
    const href = link.getAttribute('href') ?? '';
    return /etsy\.com/i.test(href);
  });
}

describe('built Studio & Care page', () => {
  it('builds /studio-and-care/ with one H1, breadcrumb, and active nav', () => {
    const { root } = readStudio();

    expect(root.querySelectorAll('h1')).toHaveLength(1);
    expect(root.querySelector('h1')?.text.trim()).toBe(STUDIO_HEADING);
    expect(root.querySelector('title')?.text.trim()).toBe(STUDIO_DOCUMENT_TITLE);

    const description = root
      .querySelector('meta[name="description"]')
      ?.getAttribute('content')
      ?.trim();
    expect(description).toBe(
      'How our ceramics take shape and how to look after the pieces you bring home.',
    );

    const canonical = root.querySelector('link[rel="canonical"]');
    expect(canonical?.getAttribute('href')).toBe(
      `https://karaft.art${STUDIO_PAGE_PATH}`,
    );

    const breadcrumb = root.querySelector('nav[aria-label="Breadcrumb"]');
    expect(breadcrumb?.querySelector('a[href="/"]')?.text.trim()).toBe('Home');
    expect(
      breadcrumb?.querySelector('[aria-current="page"]')?.text.trim(),
    ).toBe(STUDIO_BREADCRUMB);

    const currentNav = root.querySelectorAll(
      'nav[aria-label="Primary"] a[aria-current="page"]',
    );
    expect(currentNav.length).toBeGreaterThan(0);
    for (const link of currentNav) {
      expect(link.getAttribute('href')).toBe(STUDIO_PAGE_PATH);
      expect(link.text).toContain('Studio & Care');
    }
  });

  it('renders the narrative, care columns, prose, and placeholder studio photo', () => {
    const { root } = readStudio();

    expect(root.querySelector('.studio-hero__lede')?.text.trim()).toBe(
      'How our ceramics take shape and how to look\u00A0after the pieces you bring home.',
    );
    expect(root.querySelector('.studio-hero__lede')?.classNames).toContain(
      'prose',
    );

    for (const column of STUDIO_NARRATIVE) {
      expect(
        root.querySelector(`#studio-${column.id}-heading`)?.text.trim(),
      ).toBe(column.heading);
      const body = root.querySelector(
        `[aria-labelledby="studio-${column.id}-heading"] .prose`,
      );
      expect(body).toBeTruthy();
      for (const paragraph of column.paragraphs) {
            expect(body?.text).toContain(paragraph);
      }
    }

    expect(root.querySelector('#studio-care-heading')?.text.trim()).toBe(
      'Caring for ceramics',
    );
    expect(root.querySelectorAll('[data-studio-care-column]')).toHaveLength(3);
    for (const column of STUDIO_CARE_COLUMNS) {
      const item = root.querySelector(
        `[data-studio-care-column="${column.id}"]`,
      );
      expect(item?.querySelector('h3')?.text.trim()).toBe(column.heading);
      expect(item?.querySelector('.prose')?.text.trim()).toBe(column.body);
      expect(item?.querySelector('svg')?.getAttribute('aria-hidden')).toBe(
        'true',
      );
    }

    const photo = root.querySelector('[data-studio-photo] img');
    expect(photo).toBeTruthy();
    expect(photo?.getAttribute('alt')).toBe(STUDIO_HERO_IMAGE_ALT);
    expect(photo?.getAttribute('alt')?.toLowerCase()).toContain('placeholder');
    expect(photo?.getAttribute('width')).toBeTruthy();
    expect(photo?.getAttribute('height')).toBeTruthy();
    expect(root.querySelector('[data-studio-photo]')?.classNames).toContain(
      'media-frame',
    );
  });

  it('keeps every studio image frame on the 3:2 media token', () => {
    const { html, root } = readStudio();
    const frames = root.querySelectorAll('[data-studio-page] .media-frame');
    expect(frames.length).toBeGreaterThan(0);

    const css = `${collectCss(distDir)}\n${html}`;
    expect(css).toMatch(/--media-aspect:\s*3\s*\/\s*2/);
    expect(css).toMatch(
      /\.media-frame\{[^}]*aspect-ratio:\s*var\(--media-aspect\)/,
    );
    expect(css).toMatch(
      /\.media-frame :is\(img,\s*video\)\{[^}]*object-fit:\s*contain/,
    );
  });

  it('uses the shared footer trademark notice and Terms/Privacy links', () => {
    const { root } = readStudio();
    const notice = root.querySelector('footer [data-etsy-trademark-notice]');
    expect(notice?.text.trim()).toBe(ETSY_TRADEMARK_NOTICE);
    expect(
      root.querySelector('footer nav[aria-label="Legal"] a[href="/terms/"]')
        ?.text.trim(),
    ).toBe('Terms');
    expect(
      root.querySelector('footer nav[aria-label="Legal"] a[href="/privacy/"]')
        ?.text.trim(),
    ).toBe('Privacy');
  });

  it('keeps every Etsy link on https://karaftart.etsy.com with no query string', () => {
    const { html, root } = readStudio();
    const links = etsyLinks(root);
    expect(links.length).toBeGreaterThan(0);

    for (const link of links) {
      const href = link.getAttribute('href') ?? '';
      expect(href).toBe(ETSY_SHOP_URL);
      expect(href).not.toMatch(/[?#]/);
      const url = new URL(href);
      expect(url.protocol).toBe('https:');
      expect(url.hostname).toBe('karaftart.etsy.com');
      expect(url.search).toBe('');
      expect(url.hash).toBe('');
    }

    expect(html).not.toMatch(/www\.etsy\.com\/shop/i);
    expect(html).not.toMatch(/<form[\s>]/i);
    expect(html).not.toMatch(/<iframe[\s>]/i);
    expect(html).not.toMatch(
      /googletagmanager|google-analytics|facebook\.net|hotjar|segment\.com/i,
    );
  });

  it('includes /studio-and-care/ in the sitemap', () => {
    const sitemap = readFileSync(join(distDir, 'sitemap-0.xml'), 'utf8');
    expect(sitemap).toContain('https://karaft.art/studio-and-care/');
  });

  it('omits unverified food-contact, dishwasher, microwave and lead-free wording from the built studio page', () => {
    const { html, root } = readStudio();
    const searchable = [
      html,
      root.text,
      root.querySelector('meta[name="description"]')?.getAttribute('content') ??
        '',
      root.querySelector('meta[property="og:title"]')?.getAttribute('content') ??
        '',
      root
        .querySelector('meta[property="og:description"]')
        ?.getAttribute('content') ?? '',
      root
        .querySelector('meta[property="og:image:alt"]')
        ?.getAttribute('content') ?? '',
      ...root.querySelectorAll('[alt]').map((node) => node.getAttribute('alt') ?? ''),
      ...root
        .querySelectorAll('script[type="application/ld+json"]')
        .map((node) => node.innerHTML),
    ]
      .join('\n')
      .toLowerCase();

    expect(root.text).toContain(
      "Check the piece's Etsy page for any care details provided for that piece.",
    );
    expect(root.text).toContain(
      "Check each piece's specifications for the available details about its clay, firing and glaze.",
    );
    expect(
      root.querySelector('.studio-page')?.text.toLowerCase() ?? '',
    ).not.toContain('stoneware');
    for (const phrase of [
      'food contact',
      'food-safe',
      'food safe',
      'foodsafe',
      'dishwasher',
      'microwave',
      'lead-free',
      'lead free',
    ]) {
      expect(searchable, phrase).not.toContain(phrase);
    }
  });
});
