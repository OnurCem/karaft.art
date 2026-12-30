import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'node-html-parser';
import { describe, expect, it } from 'vitest';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../..');
const distDir = join(repoRoot, 'dist');
const styleguideHtmlPath = join(distDir, '_styleguide', 'index.html');

function readDist(relativePath: string): string {
  return readFileSync(join(distDir, relativePath), 'utf8');
}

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

describe('built style-guide page', () => {
  it('exists in the production build', () => {
    expect(existsSync(styleguideHtmlPath)).toBe(true);
  });

  it('carries noindex and renders every PDF p.11 button state', () => {
    const html = readFileSync(styleguideHtmlPath, 'utf8');
    const root = parse(html);

    const robots = root.querySelector('meta[name="robots"]');
    expect(robots?.getAttribute('content')).toBe('noindex');

    expect(root.querySelector('[data-button-state="default"]')?.text).toContain(
      'Buy on Etsy ↗',
    );
    expect(root.querySelector('[data-button-state="hover"]')?.text).toContain(
      'Buy on Etsy ↗',
    );
    expect(root.querySelector('[data-button-state="focus"]')?.text).toContain(
      'Buy on Etsy ↗',
    );
    expect(html).toContain('View Similar');
    expect(html).toContain('Explore the Collection');

    expect(root.querySelector('a.button')).toBeTruthy();
    expect(root.querySelector('button.button')).toBeTruthy();
    expect(root.querySelector('[disabled]')).toBeNull();
    expect(root.querySelector('.small-accent')).toBeTruthy();
    expect(root.querySelector('[data-small-accent="sold-out"]')?.text).toContain(
      'Sold Out',
    );
  });

  it('renders the FAQ accordion with native details and summary', () => {
    const root = parse(readFileSync(styleguideHtmlPath, 'utf8'));
    const accordions = root.querySelectorAll('[data-faq-accordion]');
    expect(accordions.length).toBeGreaterThan(0);

    const liveFaq = accordions[0];
    expect(liveFaq?.querySelector('.faq__heading')?.text).toContain('Mug FAQ');

    const headingIds = Array.from(accordions)
      .map((accordion) => accordion.querySelector('.faq__heading')?.getAttribute('id'))
      .filter((id): id is string => typeof id === 'string' && id.length > 0);
    expect(headingIds.length).toBe(accordions.length);
    expect(new Set(headingIds).size).toBe(headingIds.length);
    expect(headingIds).not.toContain('faq-heading');
    expect(root.querySelector('#faq-heading')).toBeNull();

    const items = liveFaq?.querySelectorAll('details.faq__item') ?? [];
    expect(items.length).toBe(5);
    for (const item of items) {
      expect(item.querySelector('summary.faq__summary')).toBeTruthy();
      expect(item.querySelector('.faq__answer')?.text.length).toBeGreaterThan(0);
      expect(item.hasAttribute('open')).toBe(false);
    }

    expect(liveFaq?.innerHTML).toContain(
      'Are the mugs dishwasher and microwave safe?',
    );

    const css = `${collectCss(distDir)}\n${readFileSync(styleguideHtmlPath, 'utf8')}`;
    expect(css).toMatch(/\.faq__answer[^{]*\{[^}]*padding-block-start:\s*var\(--space-2\)/);
  });

  it('keeps Buy on Etsy as a plain external link', () => {
    const root = parse(readFileSync(styleguideHtmlPath, 'utf8'));
    const buyLinks = root
      .querySelectorAll('a.button')
      .filter((link) => link.text.includes('Buy on Etsy ↗'));

    expect(buyLinks.length).toBeGreaterThan(0);
    for (const link of buyLinks) {
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toBe('noopener');
      expect(link.getAttribute('href')).toMatch(/^https:\/\/example\.com\//);
    }

    const etsyLinks = root
      .querySelectorAll('a[href*="etsy.com"]')
      .map((link) => link.getAttribute('href'));
    expect(etsyLinks.every((href) => href === 'https://karaftart.etsy.com')).toBe(
      true,
    );
    expect(root.innerHTML).not.toMatch(/www\.etsy\.com\/shop/i);
    expect(root.innerHTML).not.toMatch(/#f1641e/i);
  });

  it('is absent from the sitemap', () => {
    const sitemapIndex = readDist('sitemap-index.xml');
    const sitemap = readDist('sitemap-0.xml');
    expect(sitemapIndex).not.toContain('_styleguide');
    expect(sitemap).not.toContain('_styleguide');
    expect(sitemap).toContain('https://karaft.art/');
  });

  it('ships button and small-accent styles that use the design tokens', () => {
    const css = `${collectCss(distDir)}\n${readFileSync(styleguideHtmlPath, 'utf8')}`;
    expect(css).toContain('--color-accent');
    expect(css).toContain('--color-accent-hover');
    expect(css).toContain('--button-height-min');
    expect(css).toMatch(/\.small-accent\{[^}]*color:\s*var\(--color-accent-hover\)/);
    expect(css).toMatch(/min-block-size:\s*var\(--button-height-min\)/);
    expect(css).toMatch(/background-color:\s*var\(--color-accent-hover\)/);
  });
});
