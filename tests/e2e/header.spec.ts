import { expect, test, type Page } from '@playwright/test';

const MENU_LINKS = [
  { href: '/mugs/', name: 'Mugs' },
  { href: '/cups/', name: 'Cups' },
  { href: '/plates/', name: 'Plates' },
  { href: '/studio-and-care/', name: 'Studio & Care' },
  { href: 'https://karaftart.etsy.com', name: /Visit Etsy Shop/ },
] as const;

async function tabUntil(
  page: Page,
  predicate: () => Promise<boolean>,
  label: string,
): Promise<void> {
  for (let step = 0; step < 40; step += 1) {
    if (await predicate()) {
      return;
    }
    await page.keyboard.press('Tab');
  }
  throw new Error(`Could not reach ${label} with Tab`);
}

test.describe('skip link', () => {
  test('is first in tab order and targets main', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');

    await page.keyboard.press('Tab');
    const skip = page.locator('a.skip-link');
    await expect(skip).toBeFocused();
    await expect(skip).toHaveAttribute('href', '#main');

    await page.keyboard.press('Enter');
    await expect(page.locator('main#main')).toBeFocused();
  });
});

test.describe('mobile menu keyboard', () => {
  test('opens, reaches every link, and closes with focus returning to the toggle', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');

    const toggle = page.locator('summary.site-header__toggle');
    const menu = page.locator('details[data-mobile-menu]');

    await tabUntil(
      page,
      async () => toggle.evaluate((node) => node === document.activeElement),
      'the menu toggle',
    );
    await expect(toggle).toBeFocused();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');

    await page.keyboard.press('Enter');
    await expect(menu).toHaveAttribute('open', '');
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');

    for (const link of MENU_LINKS) {
      await tabUntil(
        page,
        async () => {
          const focused = page.locator(':focus');
          const href = await focused.getAttribute('href');
          return href === link.href;
        },
        `menu link ${link.href}`,
      );
      await expect(page.locator(':focus')).toHaveAttribute('href', link.href);
    }

    await page.keyboard.press('Escape');
    await expect(menu).not.toHaveAttribute('open');
    await expect(toggle).toBeFocused();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });
});
