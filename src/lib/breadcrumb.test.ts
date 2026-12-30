import { describe, expect, it } from 'vitest';
import { toBreadcrumbList } from './breadcrumb';

describe('toBreadcrumbList', () => {
  it('builds BreadcrumbList-ready data with absolute item URLs', () => {
    expect(
      toBreadcrumbList([
        { name: 'Home', href: '/' },
        { name: 'Mugs', href: '/mugs/' },
        { name: 'Speckled Latte Mug' },
      ]),
    ).toEqual({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: 'Home',
          item: 'https://karaft.art/',
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: 'Mugs',
          item: 'https://karaft.art/mugs/',
        },
        {
          '@type': 'ListItem',
          position: 3,
          name: 'Speckled Latte Mug',
        },
      ],
    });
  });
});
