import { stripBase } from './preview';

export const NAV_ITEMS = [
  { id: 'mugs', href: '/mugs/', label: 'Mugs' },
  { id: 'cups', href: '/cups/', label: 'Cups' },
  { id: 'plates', href: '/plates/', label: 'Plates' },
  { id: 'studio', href: '/studio-and-care/', label: 'Studio & Care' },
] as const;

export type NavId = (typeof NAV_ITEMS)[number]['id'];

export { ETSY_SHOP_URL } from './site';

function normalizePath(pathname: string): string {
  const path = stripBase(pathname);
  if (path.length > 1 && path.endsWith('/')) {
    return path;
  }
  return path === '/' ? '/' : `${path}/`;
}

/**
 * Which primary nav item is current. Home and other unmatched paths have none.
 * Collection prefixes cover future nested routes; product pages pass `override`.
 */
export function currentNavId(
  pathname: string,
  override?: NavId,
): NavId | undefined {
  if (override) {
    return override;
  }

  const path = normalizePath(pathname);
  for (const item of NAV_ITEMS) {
    if (path === item.href || path.startsWith(item.href)) {
      return item.id;
    }
  }
  return undefined;
}
