import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse, type HTMLElement } from 'node-html-parser';
import { describe, expect, it } from 'vitest';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../..');
const distDir = join(repoRoot, 'dist');

/** Literal phrases the site-wide scan rejects after normalization. */
const FORBIDDEN_CLAIM_PHRASES = [
  'food contact',
  'food safe',
  'foodsafe',
  'lead free',
  'dishwasher',
  'dish washer',
  'microwave',
  'micro wave',
  'oven safe',
  'freezer safe',
  'non toxic',
  'warranty',
  'guarantee',
  'free returns',
] as const;

const SHIPS_IN_DAYS_PATTERN = /\bships (?:in|within) \d+ days\b/;

function collectHtmlFiles(directory: string): string[] {
  const entries = readdirSync(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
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

function normalizeClaimText(value: string): string {
  return value.toLowerCase().replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
}

function compactClaimText(value: string): string {
  return value.toLowerCase().replace(/[-\s]+/g, '');
}

function metaContents(root: HTMLElement, selector: string): string[] {
  return root
    .querySelectorAll(selector)
    .map((node) => node.getAttribute('content') ?? '');
}

function pageScanText(root: HTMLElement): string {
  const parts = [
    root.querySelector('title')?.text ?? '',
    root.querySelector('body')?.text ?? root.text,
    ...root.querySelectorAll('[alt]').map((node) => node.getAttribute('alt') ?? ''),
    ...root
      .querySelectorAll('[aria-label]')
      .map((node) => node.getAttribute('aria-label') ?? ''),
    ...metaContents(root, 'meta[name="description"]'),
    ...metaContents(root, 'meta[property="og:title"]'),
    ...metaContents(root, 'meta[property="og:description"]'),
    ...metaContents(root, 'meta[property="og:image:alt"]'),
    ...metaContents(root, 'meta[name="twitter:title"]'),
    ...metaContents(root, 'meta[name="twitter:description"]'),
    ...metaContents(root, 'meta[name="twitter:image:alt"]'),
    ...metaContents(root, 'meta[property="twitter:title"]'),
    ...metaContents(root, 'meta[property="twitter:description"]'),
    ...root
      .querySelectorAll('script[type="application/ld+json"]')
      .map((node) => node.innerHTML),
  ];
  return parts.join('\n');
}

function isVerifiedProductCarePage(root: HTMLElement): boolean {
  return (
    root.querySelector('[data-product-page]')?.getAttribute('data-care-verified') ===
    'true'
  );
}

/**
 * Preview builds may render careVerified fixture claims without owner
 * confirmation. Those claims are allowed only inside the product care
 * section or a verified care strip. Production builds refuse unconfirmed
 * claims before they can render.
 */
function stripAllowedCareSections(root: HTMLElement): void {
  if (isVerifiedProductCarePage(root)) {
    for (const node of root.querySelectorAll('[data-care-claim]')) {
      node.remove();
    }
  }

  for (const strip of root.querySelectorAll(
    '[data-care-strip][data-care-verified="true"]',
  )) {
    strip.remove();
  }
}

function findForbiddenClaims(text: string): string[] {
  const normalized = normalizeClaimText(text);
  const compact = compactClaimText(text);
  const hits: string[] = [];

  for (const phrase of FORBIDDEN_CLAIM_PHRASES) {
    if (normalized.includes(phrase)) {
      hits.push(phrase);
    }
  }

  if (compact.includes('foodsafe') && !hits.includes('foodsafe')) {
    hits.push('foodsafe');
  }
  if (compact.includes('leadfree') && !hits.includes('lead free')) {
    hits.push('lead free');
  }
  if (compact.includes('ovensafe') && !hits.includes('oven safe')) {
    hits.push('oven safe');
  }
  if (compact.includes('freezersafe') && !hits.includes('freezer safe')) {
    hits.push('freezer safe');
  }
  if (compact.includes('nontoxic') && !hits.includes('non toxic')) {
    hits.push('non toxic');
  }
  if (compact.includes('dishwasher') && !hits.includes('dishwasher')) {
    hits.push('dishwasher');
  }
  if (compact.includes('microwave') && !hits.includes('microwave')) {
    hits.push('microwave');
  }
  if (SHIPS_IN_DAYS_PATTERN.test(normalized)) {
    hits.push('ships in or within <n> days');
  }

  return hits;
}

describe('built pages care-claim scan', () => {
  it('scans every built HTML page and rejects unverified care or shipping claims', () => {
    expect(existsSync(distDir), 'dist/ is missing; run npm run build').toBe(true);
    const pages = collectHtmlFiles(distDir);
    expect(pages.length).toBeGreaterThan(0);

    const failures: string[] = [];
    for (const pagePath of pages) {
      const html = readFileSync(pagePath, 'utf8');
      const root = parse(html);
      stripAllowedCareSections(root);
      const hits = findForbiddenClaims(pageScanText(root));
      if (hits.length > 0) {
        failures.push(`${relative(distDir, pagePath)}: ${hits.join(', ')}`);
      }
    }

    expect(failures).toEqual([]);
  });

  it('scans JSON-LD on every page and rejects care claims for unconfirmed pieces', () => {
    expect(existsSync(distDir), 'dist/ is missing; run npm run build').toBe(true);
    const pages = collectHtmlFiles(distDir);
    const failures: string[] = [];

    for (const pagePath of pages) {
      const html = readFileSync(pagePath, 'utf8');
      const root = parse(html);
      const scripts = root.querySelectorAll('script[type="application/ld+json"]');
      for (const script of scripts) {
        const hits = findForbiddenClaims(script.innerHTML);
        if (hits.length === 0) {
          continue;
        }
        const product = root.querySelector('[data-product-page]');
        const confirmed =
          product?.getAttribute('data-care-verified') === 'true' &&
          product.getAttribute('data-care-confirmed') === 'true';
        if (!confirmed) {
          failures.push(`${relative(distDir, pagePath)} JSON-LD: ${hits.join(', ')}`);
        }
      }
    }

    expect(failures).toEqual([]);
  });

  it('normalizes hyphens and whitespace before matching literal claim phrases', () => {
    expect(findForbiddenClaims('Food-Safe glaze')).toContain('food safe');
    expect(findForbiddenClaims('foodsafe')).toContain('foodsafe');
    expect(findForbiddenClaims('Lead-Free')).toContain('lead free');
    expect(findForbiddenClaims('oven-safe dish')).toContain('oven safe');
    expect(findForbiddenClaims('dish-washer safe')).toContain('dish washer');
    expect(findForbiddenClaims('micro wave safe')).toContain('micro wave');
    expect(findForbiddenClaims('ships within 3 days')).toContain(
      'ships in or within <n> days',
    );
    expect(findForbiddenClaims('ships in 5 days')).toContain(
      'ships in or within <n> days',
    );
  });
});
