import { isKaraftProductionBuild } from './legal';

/** Visible banner copy required on every public preview page, including 404. */
export const PREVIEW_BANNER_TEXT = 'Preview: sample data';

/** GitHub Pages project-site origin and path chosen by the owner. */
export const PREVIEW_SITE_ORIGIN = 'https://onurcem.github.io';
export const PREVIEW_BASE_PATH = '/karaft.art';
export const PREVIEW_SITE_URL = `${PREVIEW_SITE_ORIGIN}${PREVIEW_BASE_PATH}/`;

export const PREVIEW_ROBOTS_TXT = ['User-agent: *', 'Allow: /', ''].join('\n');

export const PREVIEW_ROBOTS_META = 'noindex, nofollow';

/**
 * Public sample-data preview builds set `KARAFT_PREVIEW=true` or `1`.
 * Production launch builds must never enable this flag.
 */
export function isKaraftPreviewBuild(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  const flag = env.KARAFT_PREVIEW;
  return flag === 'true' || flag === '1';
}

export function previewProductionConflictError(): string {
  return 'Preview builds cannot run with KARAFT_PRODUCTION or PROD. Use KARAFT_PREVIEW alone for the GitHub Pages sample-data preview.';
}

export function previewLiveSnapshotError(): string {
  return 'Preview builds use the committed fixture snapshot only. Unset ETSY_SNAPSHOT or set ETSY_SNAPSHOT=fixtures.';
}

/**
 * Fail closed when preview and production flags are combined.
 */
export function assertKaraftPreviewBuildMode(
  env: NodeJS.ProcessEnv = process.env,
): void {
  if (isKaraftPreviewBuild(env) && isKaraftProductionBuild(env)) {
    throw new Error(previewProductionConflictError());
  }
}

/**
 * Prefix a root-relative site path with the preview base when needed.
 * Production and default builds keep the original path so existing output
 * stays unchanged.
 */
export function withBase(
  pathname: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  if (
    pathname.startsWith('https://') ||
    pathname.startsWith('http://') ||
    pathname.startsWith('mailto:') ||
    pathname.startsWith('#') ||
    pathname.startsWith('//')
  ) {
    return pathname;
  }

  const prefix = isKaraftPreviewBuild(env) ? PREVIEW_BASE_PATH : '';
  if (!prefix) {
    return pathname;
  }

  const withLeading = pathname.startsWith('/') ? pathname : `/${pathname}`;
  if (withLeading === prefix || withLeading.startsWith(`${prefix}/`)) {
    return withLeading;
  }
  if (withLeading === '/') {
    return `${prefix}/`;
  }
  return `${prefix}${withLeading}`;
}

/**
 * Strip the preview base from a request path so nav and legal current-page
 * checks keep working on GitHub Pages.
 */
export function stripBase(
  pathname: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const prefix = isKaraftPreviewBuild(env) ? PREVIEW_BASE_PATH : '';
  if (!prefix) {
    return pathname;
  }
  if (pathname === prefix || pathname === `${prefix}/`) {
    return '/';
  }
  if (pathname.startsWith(`${prefix}/`)) {
    return pathname.slice(prefix.length);
  }
  return pathname;
}

const ETSY_MARKDOWN_LINK =
  /\[([^\]]*)\]\((https?:\/\/[^)\s]*etsy\.com[^)\s]*)\)/gi;
const ETSY_ABSOLUTE_URL =
  /(?:https?:)?\/\/(?:[^\s"'<>\\)]*\.)?(?:etsy\.com|etsystatic\.com|etsy\.me)(?::\d+)?(?:\/[^\s"'<>\\)]*)?/gi;
const ETSY_HOST_MENTION =
  /\b(?:[a-z0-9-]+\.)*(?:etsy\.com|etsystatic\.com|etsy\.me)\b/gi;

/**
 * Preview legal copy keeps the draft pages, but Etsy destinations become
 * inert labels so the public bundle contains no Etsy URL.
 */
export function rewritePreviewLegalMarkdown(markdown: string): string {
  return markdown
    .replace(ETSY_MARKDOWN_LINK, 'the Karaft Art Etsy shop')
    .replace(ETSY_ABSOLUTE_URL, 'the Karaft Art Etsy shop')
    .replace(ETSY_HOST_MENTION, 'the Karaft Art Etsy shop');
}

export function rewritePreviewLegalHtml(html: string): string {
  return html
    .replace(
      /<a\b[^>]*href=["'][^"']*(?:etsy\.com|etsystatic\.com|etsy\.me)[^"']*["'][^>]*>[\s\S]*?<\/a>/gi,
      'the Karaft Art Etsy shop',
    )
    .replace(ETSY_ABSOLUTE_URL, 'the Karaft Art Etsy shop')
    .replace(ETSY_HOST_MENTION, 'the Karaft Art Etsy shop');
}
