import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'node-html-parser';
import { describe, expect, it } from 'vitest';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../..');
const distDir = join(repoRoot, 'dist');

const ETSY_SHOP_HREF = 'https://karaftart.etsy.com';
const ETSY_LISTING_HREF_PATTERN =
  /^https:\/\/karaftart\.etsy\.com\/listing\/\d+(?:\/[A-Za-z0-9._~-]+)?$/;

/**
 * External hosts that already exist on the site and are intentional.
 * Instagram is the studio profile link in the footer. example.com is the
 * styleguide demo listing used only on the internal review page.
 */
const ALLOWED_OTHER_EXTERNAL_HREFS = [
  'https://www.instagram.com/karaftart/',
  'https://example.com/demo-listing',
] as const;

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
  return href === ETSY_SHOP_HREF || ETSY_LISTING_HREF_PATTERN.test(href);
}

function isAllowedExternalHref(href: string): boolean {
  if (hasQueryFragmentOrTrailingMarker(href)) {
    return false;
  }
  if (isAllowedEtsyHref(href)) {
    return true;
  }
  return (ALLOWED_OTHER_EXTERNAL_HREFS as readonly string[]).includes(href);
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
      const hrefs = root
        .querySelectorAll('[href]')
        .map((node) => node.getAttribute('href') ?? '')
        .filter((href) => href.length > 0);

      for (const href of hrefs) {
        if (!isExternalHref(href)) {
          continue;
        }

        const location = `${relative(distDir, pagePath)} → ${href}`;

        if (isShortenerHref(href)) {
          failures.push(`${location} (shortener)`);
          continue;
        }

        if (href.startsWith('https://karaft.art/') || href === 'https://karaft.art') {
          if (hasQueryFragmentOrTrailingMarker(href)) {
            failures.push(`${location} (query or fragment)`);
          }
          continue;
        }

        if (!isAllowedExternalHref(href)) {
          failures.push(location);
        }
      }
    }

    expect(failures).toEqual([]);
  });

  it('rejects etsy.me, query strings, fragments, and other Etsy hosts', () => {
    expect(isAllowedExternalHref('https://karaftart.etsy.com')).toBe(true);
    expect(
      isAllowedExternalHref(
        'https://karaftart.etsy.com/listing/9000000001/speckled-latte-mug',
      ),
    ).toBe(true);
    expect(isAllowedExternalHref('https://etsy.me/abc123')).toBe(false);
    expect(isShortenerHref('https://etsy.me/abc123')).toBe(true);
    expect(
      isAllowedExternalHref('https://karaftart.etsy.com/listing/9000000001?ref=share'),
    ).toBe(false);
    expect(
      isAllowedExternalHref('https://karaftart.etsy.com/listing/9000000001#reviews'),
    ).toBe(false);
    expect(isAllowedExternalHref('https://karaftart.etsy.com?')).toBe(false);
    expect(isAllowedExternalHref('https://karaftart.etsy.com#')).toBe(false);
    expect(isAllowedExternalHref('https://www.etsy.com/shop/KaraftArt')).toBe(false);
    expect(isAllowedExternalHref('https://www.instagram.com/karaftart/')).toBe(true);
  });
});
