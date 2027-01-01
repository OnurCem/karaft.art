import { expect, test, type Page } from '@playwright/test';

const MENU_LINKS = [
  { href: '/mugs/', name: 'Mugs' },
  { href: '/cups/', name: 'Cups' },
  { href: '/plates/', name: 'Plates' },
  { href: '/studio-and-care/', name: 'Studio & Care' },
  { href: 'https://karaftart.etsy.com', name: /Visit Etsy Shop/ },
] as const;

const MOBILE_WIDTHS = [320, 390, 768] as const;
const MENU_PAGES = ['/', '/404.html'] as const;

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

async function focusedIsInsideOpenMenu(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const menu = document.querySelector('details[data-mobile-menu]');
    const active = document.activeElement;
    return Boolean(menu && active && menu.contains(active));
  });
}

async function openMenuWithKeyboard(page: Page): Promise<void> {
  const toggle = page.locator('summary.site-header__toggle');
  await tabUntil(
    page,
    async () => toggle.evaluate((node) => node === document.activeElement),
    'the menu toggle',
  );
  await page.keyboard.press('Enter');
  await expect(page.locator('details[data-mobile-menu]')).toHaveAttribute(
    'open',
    '',
  );
}

test.describe('header logo', () => {
  for (const viewport of [
    { width: 1440, height: 900, minLogoHeight: 28 },
    { width: 390, height: 844, minLogoHeight: 24 },
  ] as const) {
    test(`is a home link with a 44px hit area at ${viewport.width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({
        width: viewport.width,
        height: viewport.height,
      });
      await page.goto('/');

      const logo = page.getByRole('link', { name: 'Karaft Art home' }).first();
      await expect(logo).toHaveAttribute('href', '/');
      await expect(logo).toHaveAccessibleName('Karaft Art home');

      const box = await logo.boundingBox();
      expect(box, 'header logo hit area').toBeTruthy();
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);

      const mark = logo.locator('svg');
      await expect(mark).toHaveAttribute('aria-hidden', 'true');
      const markBox = await mark.boundingBox();
      expect(markBox, 'header logo mark').toBeTruthy();
      expect(markBox?.height ?? 0).toBeGreaterThanOrEqual(viewport.minLogoHeight);
    });
  }
});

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

  for (const path of MENU_PAGES) {
    for (const width of MOBILE_WIDTHS) {
      test(`keeps Tab and Shift+Tab inside the open menu on ${path} at ${width}px`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 844 });
        await page.goto(path);
        await openMenuWithKeyboard(page);

        for (let step = 0; step < 12; step += 1) {
          await page.keyboard.press('Tab');
          expect(await focusedIsInsideOpenMenu(page)).toBe(true);
        }

        for (let step = 0; step < 12; step += 1) {
          await page.keyboard.press('Shift+Tab');
          expect(await focusedIsInsideOpenMenu(page)).toBe(true);
        }
      });

      test(`closes with Escape from every focused menu control on ${path} at ${width}px`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 844 });
        await page.goto(path);

        const toggle = page.locator('summary.site-header__toggle');
        const menu = page.locator('details[data-mobile-menu]');
        const focusTargets = [
          toggle,
          ...MENU_LINKS.map((link) =>
            page.locator(`#mobile-menu a[href="${link.href}"]`),
          ),
        ];

        for (const target of focusTargets) {
          await openMenuWithKeyboard(page);
          await target.focus();
          await expect(target).toBeFocused();
          await page.keyboard.press('Escape');
          await expect(menu).not.toHaveAttribute('open');
          await expect(toggle).toBeFocused();
        }
      });
    }
  }
});

test.describe('mobile menu without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('opens and closes from the toggle', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');

    const menu = page.locator('details[data-mobile-menu]');
    const toggle = page.locator('summary.site-header__toggle');
    await toggle.focus();
    await page.keyboard.press('Enter');
    await expect(menu).toHaveAttribute('open', '');
    await expect(page.locator('#mobile-menu a[href="/mugs/"]')).toBeVisible();

    await toggle.focus();
    await page.keyboard.press('Enter');
    await expect(menu).not.toHaveAttribute('open');
  });
});
