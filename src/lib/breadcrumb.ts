export interface BreadcrumbItem {
  name: string;
  /** Omit on the current page. Earlier items should include a trailing-slash path. */
  href?: string;
}

export interface BreadcrumbListItem {
  '@type': 'ListItem';
  position: number;
  name: string;
  item?: string;
}

export interface BreadcrumbListData {
  '@context': 'https://schema.org';
  '@type': 'BreadcrumbList';
  itemListElement: BreadcrumbListItem[];
}

const SITE_ORIGIN = 'https://karaft.art';

function absoluteItemUrl(href: string, site: string): string {
  return new URL(href, site).href;
}

/**
 * Map breadcrumb items to schema.org BreadcrumbList data for later JSON-LD.
 * The last item is the current page and may omit `item`.
 */
export function toBreadcrumbList(
  items: readonly BreadcrumbItem[],
  site: string = SITE_ORIGIN,
): BreadcrumbListData {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => {
      const entry: BreadcrumbListItem = {
        '@type': 'ListItem',
        position: index + 1,
        name: item.name,
      };

      if (item.href) {
        entry.item = absoluteItemUrl(item.href, site);
      }

      return entry;
    }),
  };
}
