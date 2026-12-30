import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'node-html-parser';
import { describe, expect, it } from 'vitest';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../..');
const distDir = join(repoRoot, 'dist');
const sandboxHtmlPath = join(distDir, '_sandbox', 'care-pairs', 'index.html');
const sitemapPath = join(distDir, 'sitemap-0.xml');

const CARE_FLAG_LABELS = [
  'Food safe',
  'Microwave safe',
  'Dishwasher friendly',
  'Handmade in Izmir, Turkey',
] as const;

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

function readSandbox() {
  expect(
    existsSync(sandboxHtmlPath),
    'dist/_sandbox/care-pairs/index.html is missing; run npm run build',
  ).toBe(true);
  const html = readFileSync(sandboxHtmlPath, 'utf8');
  return { html, root: parse(html) };
}

describe('/_sandbox/care-pairs/ CareStrip and PairsWith', () => {
  it('carries noindex, is omitted from the sitemap, and uses the shared footer', () => {
    const { root } = readSandbox();
    expect(root.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe(
      'noindex',
    );
    expect(existsSync(sitemapPath)).toBe(true);
    const sitemap = readFileSync(sitemapPath, 'utf8');
    expect(sitemap).not.toContain('_sandbox');
    expect(root.querySelector('footer')).toBeTruthy();
  });

  it('renders care flags for a verified piece and none for a careVerified false piece', () => {
    const { root } = readSandbox();
    const verified = root.querySelector('[data-sandbox-care="verified"]');
    const unverified = root.querySelector('[data-sandbox-care="unverified"]');

    expect(verified?.getAttribute('data-piece-slug')).toBe('speckled-latte-mug');
    expect(unverified?.getAttribute('data-piece-slug')).toBe('pairs-demo-cup');

    const verifiedStrip = verified?.querySelector('[data-care-strip]');
    expect(verifiedStrip).toBeTruthy();
    expect(verifiedStrip?.getAttribute('data-care-verified')).toBe('true');
    for (const label of CARE_FLAG_LABELS) {
      expect(verifiedStrip?.text).toContain(label);
    }

    expect(unverified?.querySelector('[data-care-strip]')).toBeNull();
    const unverifiedText = unverified?.text ?? '';
    for (const label of CARE_FLAG_LABELS) {
      expect(unverifiedText).not.toContain(label);
    }
    expect(unverified?.innerHTML ?? '').not.toContain('data-care-flag');
  });

  it('shows three available same-category pieces when a listed pair is sold out, excluding mature fixtures', () => {
    const { html, root } = readSandbox();
    const pairs = root.querySelector(
      '[data-sandbox-pairs="sold-out-top-up"] [data-pairs-with]',
    );

    expect(pairs).toBeTruthy();
    expect(pairs?.getAttribute('data-piece-slug')).toBe('pairs-demo-cup');

    const items = pairs?.querySelectorAll('[data-pair-slug]') ?? [];
    expect(items).toHaveLength(3);

    const slugs = items.map((item) => item.getAttribute('data-pair-slug'));
    expect(slugs).toEqual([
      'salt-tea-cup',
      'honey-espresso-cup',
      'clay-tumbler',
    ]);
    expect(slugs).not.toContain('oat-stoneware-saucer');
    expect(slugs).not.toContain('pairs-demo-cup');
    expect(slugs).not.toContain('synthetic-mature-cup');

    for (const item of items) {
      expect(item.getAttribute('data-availability')).not.toBe('sold-out');
      expect(item.getAttribute('data-category')).toBe('cups');
      expect(item.getAttribute('data-mature')).toBe('false');
      const card = item.querySelector('[data-product-card]');
      expect(card).toBeTruthy();
      expect(card?.querySelector('.media-frame')).toBeTruthy();
      expect(card?.querySelector('a')?.getAttribute('href')).toBe(
        `/pieces/${item.getAttribute('data-pair-slug')}/`,
      );
    }

    expect(pairs?.querySelector('.pairs-with__browse')?.getAttribute('href')).toBe(
      '/cups/',
    );
    expect(pairs?.text).toContain('Browse all cups');

    const css = `${collectCss(distDir)}\n${html}`;
    expect(css).toMatch(/--media-aspect:\s*3\s*\/\s*2/);
    expect(css).toMatch(/overflow-x:\s*auto/);
    expect(css).toMatch(/scroll-snap-type:\s*x\s+mandatory/);
  });

  it('renders nothing when pairsWith is empty and there are no top-ups', () => {
    const { root } = readSandbox();
    const empty = root.querySelector('[data-sandbox-pairs="empty"]');

    expect(empty?.getAttribute('data-piece-slug')).toBe('clay-tumbler');
    expect(empty?.querySelector('[data-pairs-with]')).toBeNull();
    expect(empty?.text ?? '').not.toContain('Pairs well with');
    expect(empty?.innerHTML ?? '').not.toContain('pairs-with');
  });
});
