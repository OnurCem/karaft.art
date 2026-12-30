import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'node-html-parser';
import { describe, expect, it } from 'vitest';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../..');
const distDir = join(repoRoot, 'dist');
const sandboxHtmlPath = join(distDir, '_sandbox', 'cards', 'index.html');
const sitemapPath = join(distDir, 'sitemap-0.xml');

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

interface CssRule {
  selector: string;
  color?: string;
  order: number;
}

function collectCssRules(css: string): CssRule[] {
  const rules: CssRule[] = [];
  const rulePattern = /([^{}]+)\{([^{}]+)\}/g;
  let order = 0;
  for (const match of css.matchAll(rulePattern)) {
    const selector = match[1]?.trim() ?? '';
    const body = match[2] ?? '';
    if (!selector || selector.startsWith('@')) {
      continue;
    }
    const colorMatch = /(?:^|;)\s*color\s*:\s*([^;]+)/.exec(body);
    rules.push({
      selector,
      color: colorMatch?.[1]?.trim(),
      order,
    });
    order += 1;
  }
  return rules;
}

function selectorSpecificity(selector: string): number {
  const cleaned = selector
    .replace(/:not\(([^)]+)\)/g, '$1')
    .replace(/\[[^\]]+\]/g, 'A')
    .replace(/::?[a-z-]+/gi, '');
  const ids = cleaned.match(/#[\w-]+/g)?.length ?? 0;
  const classes = cleaned.match(/\.[\w-]+/g)?.length ?? 0;
  const attributes = cleaned.match(/A/g)?.length ?? 0;
  return ids * 100 + (classes + attributes) * 10;
}

function ruleMatchesLabel(
  selector: string,
  classNames: string[],
): boolean {
  return selector.split(',').some((part) => {
    const trimmed = part.trim();
    if (!trimmed || trimmed.includes(' ') || trimmed.includes(':')) {
      return false;
    }
    const required = [...trimmed.matchAll(/\.([\w-]+)/g)].map(
      (match) => match[1] ?? '',
    );
    return (
      required.length > 0 && required.every((name) => classNames.includes(name))
    );
  });
}

function resolveCssValue(css: string, value: string): string {
  const variable = /^var\((--[a-z0-9-]+)\)$/i.exec(value.trim());
  if (!variable) {
    return value.trim();
  }
  const token = variable[1] ?? '';
  const tokenMatch = new RegExp(`${token}\\s*:\\s*([^;]+)`).exec(css);
  return tokenMatch?.[1]?.trim() ?? value.trim();
}

function resolveComputedColor(css: string, classNames: string[]): string {
  const winners = collectCssRules(css)
    .filter(
      (rule) => rule.color && ruleMatchesLabel(rule.selector, classNames),
    )
    .sort((left, right) => {
      const specificity =
        selectorSpecificity(left.selector) - selectorSpecificity(right.selector);
      return specificity !== 0 ? specificity : left.order - right.order;
    });

  const winning = winners.at(-1)?.color;
  if (!winning) {
    throw new Error('No color rule matched the sold-out label.');
  }
  return resolveCssValue(css, winning).toUpperCase();
}

function readSandbox() {
  expect(
    existsSync(sandboxHtmlPath),
    'dist/_sandbox/cards/index.html is missing; run npm run build',
  ).toBe(true);
  const html = readFileSync(sandboxHtmlPath, 'utf8');
  return { html, root: parse(html) };
}

describe('/_sandbox/cards/ product cards', () => {
  it('carries noindex and is omitted from the sitemap', () => {
    const { root } = readSandbox();
    expect(root.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe(
      'noindex',
    );
    expect(existsSync(sitemapPath)).toBe(true);
    const sitemap = readFileSync(sitemapPath, 'utf8');
    expect(sitemap).not.toContain('_sandbox');
  });

  it('shows an available card, a sold-out card, and the 4:3 fixture card', () => {
    const { root } = readSandbox();
    expect(root.querySelector('[data-sandbox-card="available"]')).toBeTruthy();
    expect(root.querySelector('[data-sandbox-card="sold-out"]')).toBeTruthy();
    expect(root.querySelector('[data-sandbox-card="four-three"]')).toBeTruthy();
    expect(
      root
        .querySelector('[data-sandbox-card="available"] [data-piece-slug]')
        ?.getAttribute('data-piece-slug'),
    ).toBe('speckled-latte-mug');
    expect(
      root
        .querySelector('[data-sandbox-card="sold-out"] [data-piece-slug]')
        ?.getAttribute('data-piece-slug'),
    ).toBe('olive-dip-mug');
    expect(
      root
        .querySelector('[data-sandbox-card="four-three"] [data-piece-slug]')
        ?.getAttribute('data-piece-slug'),
    ).toBe('umber-coffee-mug');
  });

  it('marks the sold-out fixture Sold Out with small-accent, no Buy link, and no View Similar link', () => {
    const { root } = readSandbox();
    const soldOutCard = root.querySelector(
      '[data-sandbox-card="sold-out"] [data-product-card]',
    );

    expect(soldOutCard).toBeTruthy();
    const soldOutLabel = soldOutCard?.querySelector('.small-accent');
    expect(soldOutLabel?.text).toContain('Sold Out');
    expect(soldOutLabel?.classList.contains('small-accent')).toBe(true);
    expect(soldOutLabel?.classList.contains('product-card__availability')).toBe(
      false,
    );

    const cardLinks = soldOutCard?.querySelectorAll('a') ?? [];
    expect(cardLinks).toHaveLength(1);
    expect(cardLinks[0]?.getAttribute('href')).toBe('/pieces/olive-dip-mug/');

    const buyLinks = cardLinks.filter((link) => /buy/i.test(link.text));
    expect(buyLinks).toEqual([]);
    expect(soldOutCard?.innerHTML ?? '').not.toMatch(/Buy on Etsy/i);
    expect(soldOutCard?.innerHTML ?? '').not.toMatch(/View Similar/i);
  });

  it('lazy-loads the available card second image', () => {
    const { root } = readSandbox();
    const availableCard = root.querySelector(
      '[data-sandbox-card="available"] [data-product-card]',
    );
    const hoverImage = availableCard?.querySelector('[data-hover-image]');

    expect(hoverImage).toBeTruthy();
    expect(hoverImage?.tagName.toLowerCase()).toBe('img');
    expect(hoverImage?.getAttribute('loading')).toBe('lazy');

    const { html } = readSandbox();
    const css = `${collectCss(distDir)}\n${html}`;
    expect(css).toMatch(
      /\.product-card__image--hover(?:\[[^\]]+\])?\{[^}]*background:\s*var\(--color-surface\)/,
    );
  });

  it('computes the sold-out label color as Deep Rust from small-accent', () => {
    const { html, root } = readSandbox();
    const soldOutLabel = root.querySelector(
      '[data-sandbox-card="sold-out"] .small-accent',
    );
    expect(soldOutLabel?.text).toContain('Sold Out');

    const css = `${collectCss(distDir)}\n${html}`;
    expect(css).toMatch(/--color-accent-hover:\s*#8E442C/i);
    expect(css).toMatch(/\.small-accent\{[^}]*color:\s*var\(--color-accent-hover\)/);
    const classNames = (soldOutLabel?.getAttribute('class') ?? '')
      .split(/\s+/)
      .filter(Boolean);
    expect(resolveComputedColor(css, classNames)).toBe('#8E442C');
  });

  it('keeps the 4:3 fixture card in a 3:2 media frame with containment', () => {
    const { html, root } = readSandbox();
    const card = root.querySelector(
      '[data-sandbox-card="four-three"] [data-product-card]',
    );
    const frame = card?.querySelector('.media-frame');
    const image = frame?.querySelector('img');

    expect(frame).toBeTruthy();
    expect(frame?.querySelector('picture')).toBeNull();
    expect(image).toBeTruthy();
    expect(image?.parentNode).toBe(frame);
    expect(image?.getAttribute('width')).toBe('1200');
    expect(image?.getAttribute('height')).toBe('900');

    const css = `${collectCss(distDir)}\n${html}`;
    expect(css).toMatch(/--media-aspect:\s*3\s*\/\s*2/);
    expect(css).toMatch(/\.media-frame\{[^}]*aspect-ratio:\s*var\(--media-aspect\)/);
    expect(css).toMatch(/object-fit:\s*contain/);
  });

  it('links each card to its product page and keeps any Buy href on the Share and Save host', () => {
    const { root } = readSandbox();
    const cards = root.querySelectorAll('[data-product-card]');
    expect(cards.length).toBe(3);

    for (const card of cards) {
      const slug = card.getAttribute('data-piece-slug');
      const productLink = card.querySelector('.product-card__link, a[href^="/pieces/"]');
      expect(productLink?.getAttribute('href')).toBe(`/pieces/${slug}/`);
      const imageAlt = productLink?.querySelector('img')?.getAttribute('alt') ?? '';
      expect(imageAlt).toBe('');
      const title = productLink?.querySelector('.product-card__title')?.text.trim() ?? '';
      expect(title.length).toBeGreaterThan(0);
    }

    const buyLinks = root
      .querySelectorAll('a')
      .filter((link) => /buy/i.test(link.text));
    for (const link of buyLinks) {
      expect(link.getAttribute('href')).toMatch(
        /^https:\/\/karaftart\.etsy\.com\//,
      );
    }
  });
});
