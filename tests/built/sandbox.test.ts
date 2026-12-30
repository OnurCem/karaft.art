import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'node-html-parser';
import { describe, expect, it } from 'vitest';
import { ETSY_TRADEMARK_NOTICE } from '../../src/lib/site';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../..');
const distDir = join(repoRoot, 'dist');
const sandboxHtmlPath = join(distDir, '_sandbox', 'index.html');
const sitemapPath = join(distDir, 'sitemap-0.xml');
const sitemapIndexPath = join(distDir, 'sitemap-index.xml');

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
    'dist/_sandbox/index.html is missing; run npm run build',
  ).toBe(true);
  const html = readFileSync(sandboxHtmlPath, 'utf8');
  return { html, root: parse(html) };
}

describe('/_sandbox/ component sandbox', () => {
  it('carries noindex, is omitted from the sitemap, and shows the trademark notice', () => {
    const { html, root } = readSandbox();

    expect(root.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe(
      'noindex',
    );

    expect(existsSync(sitemapIndexPath)).toBe(true);
    expect(existsSync(sitemapPath)).toBe(true);
    const sitemapIndex = readFileSync(sitemapIndexPath, 'utf8');
    const sitemap = readFileSync(sitemapPath, 'utf8');
    expect(sitemapIndex).not.toContain('_sandbox');
    expect(sitemap).not.toContain('_sandbox');
    expect(sitemap).toContain('https://karaft.art/');

    const pageFooter = root.querySelector('body > footer');
    const notice = pageFooter?.querySelector('[data-etsy-trademark-notice]');
    expect(notice?.text.trim()).toBe(ETSY_TRADEMARK_NOTICE);
    expect(html).toContain('data-etsy-trademark-notice');
  });

  it('renders every PDF p.11 state and the required media and legal-link states', () => {
    const { html, root } = readSandbox();

    expect(root.querySelector('h1')?.text).toContain('Component states');

    expect(root.querySelector('[data-button-state="default"]')?.text).toContain(
      'Buy on Etsy ↗',
    );
    expect(root.querySelector('[data-button-state="hover"]')?.text).toContain(
      'Buy on Etsy ↗',
    );
    expect(root.querySelector('[data-button-state="focus"]')?.text).toContain(
      'Buy on Etsy ↗',
    );
    expect(
      root.querySelector('[data-button-state="hover"] .button--preview-hover'),
    ).toBeTruthy();
    expect(
      root.querySelector('[data-button-state="focus"] .button--preview-focus'),
    ).toBeTruthy();

    const openMenu = root.querySelector('[data-sandbox-menu="open"] details');
    expect(openMenu?.hasAttribute('open')).toBe(true);
    expect(openMenu?.querySelector('#sandbox-mobile-menu')?.text).toContain(
      'Visit Etsy Shop ↗',
    );

    expect(root.querySelector('[data-sandbox-card="default"]')).toBeTruthy();
    expect(
      root.querySelector('[data-sandbox-card="hover"][data-demo-state="hover"]'),
    ).toBeTruthy();
    expect(
      root.querySelector('[data-sandbox-card="focus"][data-demo-state="focus"]'),
    ).toBeTruthy();
    expect(root.querySelector('[data-sandbox-card="sold-out"]')?.text).toContain(
      'Sold Out',
    );
    expect(
      root.querySelector('[data-sandbox-card="sold-out"] .small-accent')?.text,
    ).toContain('Sold Out');

    expect(root.querySelector('[data-sandbox-media="three-two"] .media-frame')).toBeTruthy();
    expect(root.querySelector('[data-sandbox-media="contained"] .media-frame')).toBeTruthy();
    expect(
      root
        .querySelector('[data-sandbox-media="contained"]')
        ?.getAttribute('data-piece-slug'),
    ).toBe('umber-coffee-mug');

    const faqItems = root.querySelectorAll('[data-sandbox-faq="states"] details');
    expect(faqItems.length).toBe(2);
    expect(faqItems[0]?.hasAttribute('open')).toBe(true);
    expect(faqItems[1]?.hasAttribute('open')).toBe(false);
    expect(
      root.querySelector('[data-sandbox-faq="focus"][data-demo-state="focus"]'),
    ).toBeTruthy();

    expect(html).toContain('View Similar');
    expect(root.querySelector('[data-small-accent="sold-out"]')?.text).toContain(
      'Sold Out',
    );

    expect(root.querySelector('[data-legal-state="default"]')).toBeTruthy();
    expect(
      root.querySelector('[data-legal-state="hover"][data-demo-state="hover"]'),
    ).toBeTruthy();
    expect(
      root.querySelector('[data-legal-state="focus"][data-demo-state="focus"]'),
    ).toBeTruthy();
    const currentTerms = root.querySelector(
      '[data-legal-state="current"] a[href="/terms/"]',
    );
    expect(currentTerms?.getAttribute('aria-current')).toBe('page');

    expect(root.querySelector('[data-care-strip]')).toBeTruthy();
    expect(root.querySelector('[data-pairs-with]')).toBeTruthy();
    expect(root.querySelector('nav[aria-label="Breadcrumb"]')).toBeTruthy();
    expect(root.querySelector('[data-media-gallery]')).toBeTruthy();
  });

  it('links to the existing card and gallery sandboxes instead of omitting them', () => {
    const { root } = readSandbox();
    const hrefs = root.querySelectorAll('a').map((link) => link.getAttribute('href'));
    expect(hrefs).toContain('/_sandbox/cards/');
    expect(hrefs).toContain('/_sandbox/gallery/');
  });

  it('uses fixture catalog data and does not feature the mature piece', () => {
    const { html, root } = readSandbox();

    expect(html).not.toMatch(/www\.etsy\.com\/shop/i);
    expect(html).not.toMatch(/#f1641e/i);
    expect(html).not.toContain('synthetic-mature-cup');

    const buyLinks = root
      .querySelectorAll('a.button')
      .filter((link) => link.text.includes('Buy on Etsy ↗'));
    expect(buyLinks.length).toBeGreaterThan(0);
    for (const link of buyLinks) {
      expect(link.getAttribute('href')).toBe(
        'https://karaftart.etsy.com/listing/9000000001/speckled-latte-mug',
      );
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toBe('noopener');
    }

    const pairSlugs = root
      .querySelectorAll('[data-pairs-with] [data-pair-slug]')
      .map((node) => node.getAttribute('data-pair-slug'));
    expect(pairSlugs).not.toContain('synthetic-mature-cup');
    for (const item of root.querySelectorAll('[data-pairs-with] [data-mature]')) {
      expect(item.getAttribute('data-mature')).toBe('false');
    }
  });

  it('keeps 3:2 frames, contained non-3:2 media, and Deep Rust sold-out text', () => {
    const { html, root } = readSandbox();
    const css = `${collectCss(distDir)}\n${html}`;

    expect(css).toMatch(/--media-aspect:\s*3\s*\/\s*2/);
    expect(css).toMatch(/--color-surface:\s*#F2EDE4/i);
    expect(css).toMatch(/--color-accent-hover:\s*#8E442C/i);
    expect(css).toMatch(/\.small-accent\{[^}]*color:\s*var\(--color-accent-hover\)/);
    expect(css).toMatch(/object-fit:\s*contain/);

    const containedImage = root.querySelector(
      '[data-sandbox-media="contained"] .media-frame img',
    );
    expect(containedImage?.getAttribute('width')).toBe('1200');
    expect(containedImage?.getAttribute('height')).toBe('900');

    const threeTwoImage = root.querySelector(
      '[data-sandbox-media="three-two"] .media-frame img',
    );
    expect(threeTwoImage).toBeTruthy();
    const width = Number(threeTwoImage?.getAttribute('width'));
    const height = Number(threeTwoImage?.getAttribute('height'));
    expect(width / height).toBeCloseTo(1.5, 2);
  });
});
