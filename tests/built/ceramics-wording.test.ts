import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse, type HTMLElement } from 'node-html-parser';
import { describe, expect, it } from 'vitest';
import {
  findHtmlCeramicsWordingHits,
  findManifestCeramicsWordingHits,
  formatCeramicsWordingHits,
  STUDIO_PAGE_HTML,
} from '../../src/lib/ceramics-wording';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../..');
const distDir = join(repoRoot, 'dist');

const COLLECTION_PATHS = [
  'mugs/index.html',
  'cups/index.html',
  'plates/index.html',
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

function parseJsonLd(root: HTMLElement): JsonLdNode[] {
  return root.querySelectorAll('script[type="application/ld+json"]').map((script) => {
    return JSON.parse(script.innerHTML) as JsonLdNode;
  });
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
    expect(
      htmlFiles.some((filePath) => relative(distDir, filePath) === STUDIO_PAGE_HTML),
      'Studio & Care page is missing from dist',
    ).toBe(true);
  });

  it('keeps stoneware out of site-level copy, studio, JSON-LD, alt text, aria-labels, and sections', () => {
    expect(htmlFiles.length).toBeGreaterThan(0);

    const hits = htmlFiles.flatMap((filePath) => {
      const relativePath = relative(distDir, filePath);
      const html = readFileSync(filePath, 'utf8');
      return findHtmlCeramicsWordingHits(html, relativePath);
    });

    expect(hits, formatCeramicsWordingHits(hits)).toEqual([]);
  });

  it('keeps stoneware out of the web manifest name and description', () => {
    const manifest = readFileSync(join(distDir, 'site.webmanifest'), 'utf8');
    const hits = findManifestCeramicsWordingHits(manifest);
    expect(hits, formatCeramicsWordingHits(hits)).toEqual([]);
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
