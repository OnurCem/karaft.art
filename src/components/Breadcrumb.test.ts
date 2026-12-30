import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { parse } from 'node-html-parser';
import { describe, expect, it } from 'vitest';
import Breadcrumb from './Breadcrumb.astro';

async function renderBreadcrumb(
  items: { name: string; href?: string }[],
): Promise<ReturnType<typeof parse>> {
  const container = await AstroContainer.create();
  const html = await container.renderToString(Breadcrumb, {
    props: { items },
  });
  return parse(html);
}

describe('Breadcrumb markup', () => {
  it('renders a labelled nav, ordered list, and aria-current on the last item', async () => {
    const root = await renderBreadcrumb([
      { name: 'Home', href: '/' },
      { name: 'Mugs', href: '/mugs/' },
      { name: 'Speckled Latte Mug' },
    ]);

    const nav = root.querySelector('nav');
    expect(nav?.getAttribute('aria-label')).toBe('Breadcrumb');

    const list = nav?.querySelector('ol');
    expect(list).toBeTruthy();

    const items = list?.querySelectorAll('li') ?? [];
    expect(items).toHaveLength(3);

    const links = list?.querySelectorAll('a') ?? [];
    expect(links.map((link) => [link.getAttribute('href'), link.text.trim()])).toEqual([
      ['/', 'Home'],
      ['/mugs/', 'Mugs'],
    ]);

    const current = list?.querySelector('[aria-current="page"]');
    expect(current?.text.trim()).toBe('Speckled Latte Mug');
    expect(current?.tagName).toBe('SPAN');
    expect(list?.querySelector('a[aria-current]')).toBeNull();
  });

  it('does not render a breadcrumb when there are no items', async () => {
    const root = await renderBreadcrumb([]);
    expect(root.querySelector('nav')).toBeNull();
  });
});
