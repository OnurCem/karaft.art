import { isKaraftPreviewBuild, PREVIEW_SITE_ORIGIN, withBase } from './preview';

const SITE_ORIGIN = 'https://karaft.art';

function withTrailingSlash(pathname: string): string {
  if (pathname === '' || pathname === '/') {
    return '/';
  }

  const withLeading = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

function defaultSiteOrigin(): string {
  return isKaraftPreviewBuild() ? PREVIEW_SITE_ORIGIN : SITE_ORIGIN;
}

/**
 * Build an absolute canonical URL with a trailing slash.
 * Preview builds resolve against the GitHub Pages project origin and base.
 */
export function canonicalUrl(
  pathname: string,
  site: URL | string | undefined = defaultSiteOrigin(),
): string {
  const origin = site ?? defaultSiteOrigin();
  return new URL(withTrailingSlash(withBase(pathname)), origin).href;
}

export function absoluteSiteUrl(
  pathOrUrl: string,
  site: URL | string | undefined = defaultSiteOrigin(),
): string {
  if (/^https?:\/\//i.test(pathOrUrl)) {
    return pathOrUrl;
  }

  return new URL(withBase(pathOrUrl), site ?? defaultSiteOrigin()).href;
}
