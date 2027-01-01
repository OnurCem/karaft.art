import { isKaraftProductionBuild } from './legal';

/** Visible banner copy required on every public preview page, including 404. */
export const PREVIEW_BANNER_TEXT = 'Preview: sample data';

/** GitHub Pages project-site origin and path chosen by the owner. */
export const PREVIEW_SITE_ORIGIN = 'https://onurcem.github.io';
export const PREVIEW_BASE_PATH = '/karaft.art';
export const PREVIEW_SITE_URL = `${PREVIEW_SITE_ORIGIN}${PREVIEW_BASE_PATH}/`;

export const PREVIEW_ROBOTS_TXT = ['User-agent: *', 'Allow: /', ''].join('\n');

export const PREVIEW_ROBOTS_META = 'noindex, nofollow';

/** Exact preview-only legal notice required above the draft legal prose. */
export const PREVIEW_LEGAL_NOTICE_LEAD = 'About this preview:';
export const PREVIEW_LEGAL_NOTICE =
  "This preview is hosted on GitHub Pages. It shows synthetic sample data, does not use data retrieved from Etsy's API, and has no links to Etsy or Share & Save. GitHub receives visitors' request data, such as IP addresses, to serve this preview. The draft text below describes the planned karaft.art website and applies to this preview only as corrected by this notice.";
export const PREVIEW_LEGAL_NOTICE_TEXT = `${PREVIEW_LEGAL_NOTICE_LEAD} ${PREVIEW_LEGAL_NOTICE}`;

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

const PREVIEW_TERMS_SHARE_SAVE =
  /Links from this site to (?:karaftart\.etsy\.com|the Karaft Art Etsy shop) are Etsy Share (?:&amp;|&) Save links; if you buy after following one, Etsy may refund part of its transaction fees to Karaft Art\./gi;
const PREVIEW_APOSTROPHE = String.raw`(?:'|’|&#39;|&apos;|&#8217;|&#x2019;)`;
const PREVIEW_TERMS_CATALOG = new RegExp(
  String.raw`Catalog details such as titles, photos, prices, and availability come from the Karaft Art Etsy shop through Etsy${PREVIEW_APOSTROPHE}s API; check the listing on Etsy for current information before you buy\.`,
  'gi',
);
const PREVIEW_PRIVACY_SHARE_SAVE = new RegExp(
  String.raw`Etsy records visits that arrive through this site${PREVIEW_APOSTROPHE}s Share (?:&amp;|&) Save links\.`,
  'gi',
);
const PREVIEW_HOSTING_PLACEHOLDER =
  /Hosting provider: \[HOSTING PROVIDER PENDING\]\./gi;

/**
 * Preview legal copy keeps the draft pages, but Etsy destinations become
 * inert labels and preview-inaccurate statements are corrected.
 */
export function rewritePreviewLegalCopy(text: string): string {
  const amp = text.includes('&amp;') ? '&amp;' : '&';
  return text
    .replace(
      PREVIEW_TERMS_SHARE_SAVE,
      `This preview has no links to Etsy or Share ${amp} Save.`,
    )
    .replace(
      PREVIEW_TERMS_CATALOG,
      'Catalog details such as titles, photos, prices, and availability on this preview are synthetic sample data.',
    )
    .replace(
      PREVIEW_PRIVACY_SHARE_SAVE,
      `This preview has no Share ${amp} Save links.`,
    )
    .replace(
      PREVIEW_HOSTING_PLACEHOLDER,
      'Hosting provider for this preview: GitHub Pages.',
    )
    .replace(
      /in the Karaft Art shop at (?:\[https:\/\/karaftart\.etsy\.com\]\(https:\/\/karaftart\.etsy\.com\)|the Karaft Art Etsy shop)/gi,
      'in the Karaft Art Etsy shop',
    );
}

export function rewritePreviewLegalMarkdown(markdown: string): string {
  return rewritePreviewLegalCopy(
    markdown
      .replace(ETSY_MARKDOWN_LINK, 'the Karaft Art Etsy shop')
      .replace(ETSY_ABSOLUTE_URL, 'the Karaft Art Etsy shop')
      .replace(ETSY_HOST_MENTION, 'the Karaft Art Etsy shop'),
  );
}

export function rewritePreviewLegalHtml(html: string): string {
  return rewritePreviewLegalCopy(
    html
      .replace(
        /<a\b[^>]*href=["'][^"']*(?:etsy\.com|etsystatic\.com|etsy\.me)[^"']*["'][^>]*>[\s\S]*?<\/a>/gi,
        'the Karaft Art Etsy shop',
      )
      .replace(ETSY_ABSOLUTE_URL, 'the Karaft Art Etsy shop')
      .replace(ETSY_HOST_MENTION, 'the Karaft Art Etsy shop'),
  );
}
