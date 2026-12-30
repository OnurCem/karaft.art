import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse, type HTMLElement } from 'node-html-parser';
import { describe, expect, it } from 'vitest';
import { DEFAULT_OG_IMAGE } from '../../src/lib/metadata';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../..');
const distDir = join(repoRoot, 'dist');

const STONEWARE = /stoneware/i;
const DEFAULT_OG_IMAGE_URL = `https://karaft.art${DEFAULT_OG_IMAGE}`;

const COLLECTION_PATHS = [
  'mugs/index.html',
  'cups/index.html',
  'plates/index.html',
] as const;

const SOCIAL_META_SELECTORS = [
  'meta[name="description"]',
  'meta[property="og:title"]',
  'meta[property="og:description"]',
  'meta[property="og:image:alt"]',
  'meta[name="twitter:title"]',
  'meta[name="twitter:description"]',
  'meta[name="twitter:image:alt"]',
] as const;

interface JsonLdNode {
  '@type'?: string;
  name?: string;
  description?: string;
  mainEntity?: Array<{
    name?: string;
    acceptedAnswer?: { text?: string };
  }>;
}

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

function readPage(relativePath: string) {
  const html = readFileSync(join(distDir, relativePath), 'utf8');
  return { html, root: parse(html) };
}

function isProductPage(relativePath: string): boolean {
  return /^pieces\/[^/]+\/index\.html$/.test(relativePath);
}

function isStudioPage(relativePath: string): boolean {
  return relativePath === 'studio-and-care/index.html';
}

function metaContent(root: HTMLElement, selector: string): string {
  return root.querySelector(selector)?.getAttribute('content')?.trim() ?? '';
}

function parseJsonLd(root: HTMLElement): JsonLdNode[] {
  return root.querySelectorAll('script[type="application/ld+json"]').map((script) => {
    return JSON.parse(script.innerHTML) as JsonLdNode;
  });
}

/**
 * Site-level strings named by T-020c: header, footer, titles, descriptions,
 * Open Graph and Twitter tags, plus Organization and FAQPage JSON-LD.
 * Product-page titles and descriptions come from the piece itself and are
 * omitted here. Studio & Care unique copy is owned by T-020b.
 */
function siteLevelSnippets(relativePath: string, root: HTMLElement): string[] {
  const snippets: string[] = [];

  const header = root.querySelector('header');
  const footer = root.querySelector('footer');
  expect(header, `${relativePath} is missing a header`).toBeTruthy();
  expect(footer, `${relativePath} is missing a footer`).toBeTruthy();
  snippets.push(header?.text ?? '', footer?.text ?? '');

  const usesDefaultOg =
    metaContent(root, 'meta[property="og:image"]') === DEFAULT_OG_IMAGE_URL;

  if (!isProductPage(relativePath) && !isStudioPage(relativePath)) {
    snippets.push(root.querySelector('title')?.text.trim() ?? '');
    for (const selector of SOCIAL_META_SELECTORS) {
      snippets.push(metaContent(root, selector));
    }
  } else if (usesDefaultOg) {
    snippets.push(
      metaContent(root, 'meta[property="og:image:alt"]'),
      metaContent(root, 'meta[name="twitter:image:alt"]'),
    );
  }

  for (const node of parseJsonLd(root)) {
    if (node['@type'] === 'Organization' || node['@type'] === 'FAQPage') {
      snippets.push(JSON.stringify(node));
    }
  }

  return snippets;
}

function visibleFaqs(root: HTMLElement) {
  return root.querySelectorAll('[data-faq-accordion] details.faq__item').map((item) => ({
    question: item.querySelector('.faq__question')?.text.trim() ?? '',
    answer: item.querySelector('.faq__answer')?.text.trim() ?? '',
  }));
}

describe('built ceramics wording', () => {
  const htmlFiles = collectHtmlFiles(distDir);

  it('builds HTML pages to scan', () => {
    expect(htmlFiles.length).toBeGreaterThan(0);
  });

  it('keeps stoneware out of site-level chrome, metadata, and structured data', () => {
    expect(htmlFiles.length).toBeGreaterThan(0);

    for (const filePath of htmlFiles) {
      const relativePath = relative(distDir, filePath);
      const { root } = readPage(relativePath);
      const snippets = siteLevelSnippets(relativePath, root);

      for (const snippet of snippets) {
        expect(
          snippet,
          `${relativePath} site-level text contains stoneware: ${snippet}`,
        ).not.toMatch(STONEWARE);
      }
    }
  });

  it('keeps stoneware out of home copy and collection intros, guides, and FAQs', () => {
    const { root: home } = readPage('index.html');
    const homeMain = home.querySelector('main');
    expect(homeMain).toBeTruthy();

    for (const card of homeMain?.querySelectorAll(
      '[data-product-card], [data-collection-card], [data-home-hero] img',
    ) ?? []) {
      card.remove();
    }
    expect(homeMain?.text ?? '').not.toMatch(STONEWARE);

    for (const relativePath of COLLECTION_PATHS) {
      const { root } = readPage(relativePath);
      const intro = root.querySelector('.collection-page__intro')?.text ?? '';
      const guide = root.querySelector('[data-buying-guide]')?.text ?? '';
      const faq = root.querySelector('[data-faq-accordion]')?.text ?? '';

      expect(intro, `${relativePath} intro`).not.toMatch(STONEWARE);
      expect(guide, `${relativePath} buying guide`).not.toMatch(STONEWARE);
      expect(faq, `${relativePath} FAQ`).not.toMatch(STONEWARE);
    }
  });

  it.each(COLLECTION_PATHS)(
    '%s FAQPage JSON-LD still matches the visible FAQs exactly',
    (relativePath) => {
      const { root } = readPage(relativePath);
      const faqPages = parseJsonLd(root).filter((node) => node['@type'] === 'FAQPage');
      const visible = visibleFaqs(root);

      expect(visible.length).toBeGreaterThan(0);
      expect(faqPages).toHaveLength(1);
      expect(
        faqPages[0]?.mainEntity?.map((entry) => ({
          question: entry.name,
          answer: entry.acceptedAnswer?.text,
        })),
      ).toEqual(visible);
    },
  );
});
