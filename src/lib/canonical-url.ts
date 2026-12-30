const SITE_ORIGIN = 'https://karaft.art';

function withTrailingSlash(pathname: string): string {
  if (pathname === '' || pathname === '/') {
    return '/';
  }

  const withLeading = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

/**
 * Build an absolute canonical URL on https://karaft.art/ with a trailing slash.
 */
export function canonicalUrl(
  pathname: string,
  site: URL | string | undefined = SITE_ORIGIN,
): string {
  const origin = site ?? SITE_ORIGIN;
  return new URL(withTrailingSlash(pathname), origin).href;
}

export function absoluteSiteUrl(
  pathOrUrl: string,
  site: URL | string | undefined = SITE_ORIGIN,
): string {
  if (/^https?:\/\//i.test(pathOrUrl)) {
    return pathOrUrl;
  }

  return new URL(pathOrUrl, site ?? SITE_ORIGIN).href;
}
