import { parse, type HTMLElement } from 'node-html-parser';
import { DEFAULT_OG_IMAGE, DEFAULT_OG_IMAGE_ALT } from './metadata';

export const STONEWARE_PATTERN = /stoneware/i;

export const STUDIO_PAGE_HTML = 'studio-and-care/index.html';

const DEFAULT_OG_IMAGE_PATH = DEFAULT_OG_IMAGE;

const SOCIAL_META_SELECTORS = [
  'meta[name="description"]',
  'meta[property="og:title"]',
  'meta[property="og:description"]',
  'meta[property="og:image:alt"]',
  'meta[property="og:site_name"]',
  'meta[name="twitter:title"]',
  'meta[name="twitter:description"]',
  'meta[name="twitter:image:alt"]',
] as const;

const PRODUCT_IMAGE_ALT_SELECTORS = [
  'meta[property="og:image:alt"]',
  'meta[name="twitter:image:alt"]',
] as const;

/**
 * Piece-bound markup. Removing these nodes leaves site-level copy, chrome,
 * and section labels in place, including on product, home, and collection pages.
 */
const PER_PIECE_SELECTORS = [
  '[data-product-card]',
  '[data-media-gallery]',
  '[data-hero-image]',
  '[data-collection-card] img',
  '[data-collection-card] picture',
  '[data-collection-card] source',
  'li[data-piece-slug]',
  '[data-product-page] h1',
  '[data-product-subtitle]',
  '[data-product-tagline]',
  '.product-page__story-body',
  '.product-page__table td',
  '[data-product-page] .breadcrumb [aria-current="page"]',
] as const;

export type CeramicsWordingSurface =
  | 'studio-page'
  | 'json-ld'
  | 'img-alt'
  | 'aria-label'
  | 'page-section'
  | 'chrome'
  | 'metadata'
  | 'manifest-name'
  | 'manifest-description';

export interface CeramicsWordingHit {
  surface: CeramicsWordingSurface;
  location: string;
  value: string;
}

export function isProductHtmlPath(relativePath: string): boolean {
  return /^pieces\/[^/]+\/index\.html$/.test(relativePath);
}

export function isStudioHtmlPath(relativePath: string): boolean {
  return relativePath === STUDIO_PAGE_HTML;
}

function containsStoneware(value: string): boolean {
  return STONEWARE_PATTERN.test(value);
}

function metaContent(root: HTMLElement, selector: string): string {
  return root.querySelector(selector)?.getAttribute('content')?.trim() ?? '';
}

function jsonLdType(value: unknown): string | undefined {
  if (!value || typeof value !== 'object') {
    return undefined;
  }
  const type = (value as { '@type'?: unknown })['@type'];
  return typeof type === 'string' ? type : undefined;
}

/** Product JSON-LD is per-piece catalog data, including listing URLs and titles. */
export function isPerPieceJsonLd(raw: string): boolean {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      return (
        parsed.length > 0 &&
        parsed.every((entry) => jsonLdType(entry) === 'Product')
      );
    }
    return jsonLdType(parsed) === 'Product';
  } catch {
    return false;
  }
}

export function stripPerPieceData(root: HTMLElement): void {
  for (const selector of PER_PIECE_SELECTORS) {
    for (const node of root.querySelectorAll(selector)) {
      node.remove();
    }
  }
}

function usesDefaultOgImage(root: HTMLElement): boolean {
  const ogImage = metaContent(root, 'meta[property="og:image"]');
  return (
    ogImage.endsWith(DEFAULT_OG_IMAGE_PATH) ||
    ogImage.endsWith('og-default.png')
  );
}

function pushHit(
  hits: CeramicsWordingHit[],
  surface: CeramicsWordingSurface,
  location: string,
  value: string,
): void {
  if (value && containsStoneware(value)) {
    hits.push({ surface, location, value });
  }
}

function scanAttributes(
  hits: CeramicsWordingHit[],
  root: HTMLElement,
  relativePath: string,
): void {
  for (const image of root.querySelectorAll('img')) {
    const alt = image.getAttribute('alt') ?? '';
    pushHit(hits, 'img-alt', `${relativePath} img[alt]`, alt);
  }

  for (const node of root.querySelectorAll('[aria-label]')) {
    const label = node.getAttribute('aria-label') ?? '';
    pushHit(hits, 'aria-label', `${relativePath} [aria-label]`, label);
  }
}

function scanChrome(
  hits: CeramicsWordingHit[],
  root: HTMLElement,
  relativePath: string,
): void {
  const regions: Array<[string, HTMLElement | null]> = [
    ['header', root.querySelector('header')],
    ['footer', root.querySelector('footer')],
    ['skip-link', root.querySelector('a.skip-link')],
  ];

  for (const [name, region] of regions) {
    if (!region) {
      continue;
    }
    pushHit(hits, 'chrome', `${relativePath} ${name}`, region.text);
  }
}

/**
 * Collect site-level "stoneware" hits from a built HTML document.
 * Per-piece overlay and Etsy fields are removed by markup before scanning.
 */
export function findHtmlCeramicsWordingHits(
  html: string,
  relativePath: string,
): CeramicsWordingHit[] {
  const hits: CeramicsWordingHit[] = [];
  const root = parse(html);
  const productPage = isProductHtmlPath(relativePath);
  const studioPage = isStudioHtmlPath(relativePath);

  for (const script of root.querySelectorAll(
    'script[type="application/ld+json"]',
  )) {
    const raw = script.innerHTML;
    if (isPerPieceJsonLd(raw)) {
      continue;
    }
    pushHit(hits, 'json-ld', `${relativePath} JSON-LD`, raw);
  }

  if (!productPage) {
    pushHit(
      hits,
      'metadata',
      `${relativePath} title`,
      root.querySelector('title')?.text.trim() ?? '',
    );
    for (const selector of SOCIAL_META_SELECTORS) {
      pushHit(
        hits,
        'metadata',
        `${relativePath} ${selector}`,
        metaContent(root, selector),
      );
    }
  } else if (usesDefaultOgImage(root)) {
    for (const selector of PRODUCT_IMAGE_ALT_SELECTORS) {
      const content = metaContent(root, selector);
      if (content === DEFAULT_OG_IMAGE_ALT || containsStoneware(content)) {
        pushHit(
          hits,
          'metadata',
          `${relativePath} ${selector}`,
          content,
        );
      }
    }
    pushHit(
      hits,
      'metadata',
      `${relativePath} meta[property="og:site_name"]`,
      metaContent(root, 'meta[property="og:site_name"]'),
    );
  } else {
    pushHit(
      hits,
      'metadata',
      `${relativePath} meta[property="og:site_name"]`,
      metaContent(root, 'meta[property="og:site_name"]'),
    );
  }

  stripPerPieceData(root);

  for (const script of root.querySelectorAll('script')) {
    script.remove();
  }

  scanChrome(hits, root, relativePath);
  scanAttributes(hits, root, relativePath);

  const main = root.querySelector('main');
  pushHit(
    hits,
    studioPage ? 'studio-page' : 'page-section',
    `${relativePath} main`,
    main?.text ?? '',
  );

  return hits;
}

export function findManifestCeramicsWordingHits(
  manifestJson: string,
): CeramicsWordingHit[] {
  const hits: CeramicsWordingHit[] = [];
  const manifest = JSON.parse(manifestJson) as {
    name?: unknown;
    description?: unknown;
  };

  if (typeof manifest.name === 'string') {
    pushHit(hits, 'manifest-name', 'site.webmanifest name', manifest.name);
  }
  if (typeof manifest.description === 'string') {
    pushHit(
      hits,
      'manifest-description',
      'site.webmanifest description',
      manifest.description,
    );
  }

  return hits;
}

export function formatCeramicsWordingHits(
  hits: readonly CeramicsWordingHit[],
): string {
  return hits
    .map((hit) => `${hit.surface} @ ${hit.location}: ${hit.value}`)
    .join('\n');
}
