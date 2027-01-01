import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'node-html-parser';
import { describe, expect, it } from 'vitest';
import { isKaraftCanonicalListingUrl } from '../../src/lib/etsy/share-save';
import { APPROVED_CONTACT_EMAIL } from '../../src/lib/site';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../..');
const distDir = join(repoRoot, 'dist');

const ETSY_SHOP_HREF = 'https://karaftart.etsy.com';

/**
 * Approved contact mailto links. Driven by the single site config constant,
 * which stays empty until Onur supplies the monitored address.
 */
export const ALLOWED_MAILTO_HREFS: readonly string[] =
  APPROVED_CONTACT_EMAIL.trim().length === 0
    ? []
    : [`mailto:${APPROVED_CONTACT_EMAIL}`];

/**
 * External hosts that already exist on the site and are intentional.
 * Instagram is the studio profile link in the footer. example.com is the
 * styleguide demo listing used only on the internal review page.
 */
const ALLOWED_OTHER_EXTERNAL_HREFS = [
  'https://www.instagram.com/karaftart/',
] as const;

const STYLEGUIDE_DEMO_HREF = 'https://example.com/demo-listing';

const SHORTENER_HOSTS = [
  'etsy.me',
  'bit.ly',
  'bitly.com',
  'tinyurl.com',
  't.co',
  'goo.gl',
  'ow.ly',
  'is.gd',
  'buff.ly',
  'rebrand.ly',
  'cutt.ly',
  'shorturl.at',
  'tiny.cc',
  'rb.gy',
  'lnkd.in',
] as const;

const URL_IN_TEXT_PATTERN = /(?:https?:)?\/\/[^\s"'<>\\]+/gi;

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

function isExternalHref(href: string): boolean {
  return /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(href);
}

function hostnameOf(href: string): string | null {
  try {
    return new URL(href, 'https://karaft.art').hostname.toLowerCase();
  } catch {
    return null;
  }
}

function isShortenerHref(href: string): boolean {
  const hostname = hostnameOf(href);
  if (!hostname) {
    return /etsy\.me/i.test(href);
  }
  return SHORTENER_HOSTS.some(
    (host) => hostname === host || hostname.endsWith(`.${host}`),
  );
}

function hasQueryFragmentOrTrailingMarker(href: string): boolean {
  return href.includes('?') || href.includes('#');
}

function isAllowedEtsyHref(href: string): boolean {
  return (
    href === ETSY_SHOP_HREF ||
    href === `${ETSY_SHOP_HREF}/` ||
    isKaraftCanonicalListingUrl(href)
  );
}

function isStyleguidePage(pagePath: string): boolean {
  const normalized = pagePath.replaceAll('\\', '/');
  return (
    normalized.includes('/_styleguide/') ||
    normalized.startsWith('_styleguide/') ||
    relative(distDir, pagePath).replaceAll('\\', '/').startsWith('_styleguide/')
  );
}

function isAllowedMailto(href: string): boolean {
  return ALLOWED_MAILTO_HREFS.includes(href);
}

function isAllowedExternalHref(href: string, pagePath: string): boolean {
  if (hasQueryFragmentOrTrailingMarker(href)) {
    return false;
  }
  if (href.toLowerCase().startsWith('mailto:')) {
    return isAllowedMailto(href);
  }
  if (isAllowedEtsyHref(href)) {
    return true;
  }
  if (href === STYLEGUIDE_DEMO_HREF) {
    return isStyleguidePage(pagePath);
  }
  return (ALLOWED_OTHER_EXTERNAL_HREFS as readonly string[]).includes(href);
}

function collectJsonLdUrls(value: unknown, urls: string[]): void {
  if (typeof value === 'string') {
    const matches = value.match(URL_IN_TEXT_PATTERN) ?? [];
    urls.push(...matches);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      collectJsonLdUrls(item, urls);
    }
    return;
  }
  if (value && typeof value === 'object') {
    for (const item of Object.values(value)) {
      collectJsonLdUrls(item, urls);
    }
  }
}

function inspectExternalUrl(
  href: string,
  pagePath: string,
  location: string,
  failures: string[],
): void {
  if (href !== href.trim()) {
    failures.push(`${location} (leading or trailing whitespace)`);
    return;
  }
  if (!isExternalHref(href)) {
    return;
  }
  if (isShortenerHref(href)) {
    failures.push(`${location} (shortener)`);
    return;
  }
  if (href.startsWith('https://karaft.art/') || href === 'https://karaft.art') {
    if (hasQueryFragmentOrTrailingMarker(href)) {
      failures.push(`${location} (query or fragment)`);
    }
    return;
  }
  if (href === 'https://schema.org' || href.startsWith('https://schema.org/')) {
    return;
  }
  if (!isAllowedExternalHref(href, pagePath)) {
    failures.push(location);
  }
}

describe('built pages external-link scan', () => {
  it('allows only Share & Save Etsy hrefs and the listed intentional external hosts', () => {
    expect(existsSync(distDir), 'dist/ is missing; run npm run build').toBe(true);
    const pages = collectHtmlFiles(distDir);
    expect(pages.length).toBeGreaterThan(0);

    const failures: string[] = [];

    for (const pagePath of pages) {
      const html = readFileSync(pagePath, 'utf8');
      const root = parse(html);

      for (const meta of root.querySelectorAll('meta[http-equiv]')) {
        const equiv = meta.getAttribute('http-equiv') ?? '';
        if (equiv.toLowerCase() === 'refresh') {
          failures.push(
            `${relative(distDir, pagePath)} → meta refresh ${meta.getAttribute('content') ?? ''}`,
          );
        }
      }

      const hrefs = root
        .querySelectorAll('[href]')
        .map((node) => node.getAttribute('href') ?? '')
        .filter((href) => href.length > 0);

      for (const href of hrefs) {
        inspectExternalUrl(
          href,
          pagePath,
          `${relative(distDir, pagePath)} → ${href}`,
          failures,
        );
      }

      for (const script of root.querySelectorAll(
        'script[type="application/ld+json"]',
      )) {
        let parsed: unknown;
        try {
          parsed = JSON.parse(script.innerHTML);
        } catch {
          failures.push(`${relative(distDir, pagePath)} → invalid JSON-LD`);
          continue;
        }
        const urls: string[] = [];
        collectJsonLdUrls(parsed, urls);
        for (const url of urls) {
          inspectExternalUrl(
            url.replace(/[),.;]+$/, ''),
            pagePath,
            `${relative(distDir, pagePath)} JSON-LD → ${url}`,
            failures,
          );
        }
      }
    }

    expect(failures).toEqual([]);
  });

  it('rejects etsy.me, query strings, fragments, and other Etsy hosts', () => {
    expect(isAllowedExternalHref('https://karaftart.etsy.com', 'index.html')).toBe(
      true,
    );
    expect(
      isAllowedExternalHref(
        'https://karaftart.etsy.com/listing/9000000001/speckled-latte-mug',
        'index.html',
      ),
    ).toBe(true);
    expect(isAllowedExternalHref('https://etsy.me/abc123', 'index.html')).toBe(
      false,
    );
    expect(isShortenerHref('https://etsy.me/abc123')).toBe(true);
    expect(
      isAllowedExternalHref(
        'https://karaftart.etsy.com/listing/9000000001?ref=share',
        'index.html',
      ),
    ).toBe(false);
    expect(
      isAllowedExternalHref(
        'https://karaftart.etsy.com/listing/9000000001',
        'index.html',
      ),
    ).toBe(false);
    expect(
      isAllowedExternalHref(
        'https://karaftart.etsy.com/listing/9000000001/speckled-latte-mug/',
        'index.html',
      ),
    ).toBe(false);
    expect(
      isAllowedExternalHref(
        'https://karaftart.etsy.com/listing/9000000001#reviews',
        'index.html',
      ),
    ).toBe(false);
    expect(isAllowedExternalHref('https://karaftart.etsy.com?', 'index.html')).toBe(
      false,
    );
    expect(isAllowedExternalHref('https://karaftart.etsy.com#', 'index.html')).toBe(
      false,
    );
    expect(
      isAllowedExternalHref('https://www.etsy.com/shop/KaraftArt', 'index.html'),
    ).toBe(false);
    expect(
      isAllowedExternalHref('https://www.instagram.com/karaftart/', 'index.html'),
    ).toBe(true);
    expect(
      isAllowedExternalHref(
        'https://karaftart.etsy.com/listing/9000000001/speckled-latte-mug',
        'pieces/speckled-latte-mug/index.html',
      ),
    ).toBe(true);
    expect(ALLOWED_MAILTO_HREFS).toEqual(
      APPROVED_CONTACT_EMAIL.trim().length === 0
        ? []
        : [`mailto:${APPROVED_CONTACT_EMAIL}`],
    );
    expect(
      isAllowedExternalHref('mailto:scanner-negative@karaft.invalid', 'index.html'),
    ).toBe(false);
    expect(
      isAllowedExternalHref(
        'mailto:scanner-negative@karaft.invalid?subject=hello',
        'index.html',
      ),
    ).toBe(false);
    expect(
      isAllowedExternalHref(STYLEGUIDE_DEMO_HREF, '_styleguide/index.html'),
    ).toBe(true);
    expect(isAllowedExternalHref(STYLEGUIDE_DEMO_HREF, 'index.html')).toBe(false);
  });
});
