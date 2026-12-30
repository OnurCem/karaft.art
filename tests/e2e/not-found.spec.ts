import { mkdirSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';

const screenshotDir = process.env.NOT_FOUND_SCREENSHOT_DIR ?? 'test-results';

async function expectHitArea(locator: Locator): Promise<void> {
  const box = await locator.boundingBox();
  expect(box, 'expected a visible hit area').toBeTruthy();
  expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
}

async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => {
    const doc = document.documentElement;
    return doc.scrollWidth - doc.clientWidth;
  });
  expect(overflow).toBeLessThanOrEqual(1);
}

async function openNotFound(page: Page): Promise<void> {
  const response = await page.goto('/this-page-is-not-on-karaft/');
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    "This piece isn't here",
  );
}

for (const viewport of [
  { name: '1440', width: 1440, height: 900 },
  { name: '390', width: 390, height: 844 },
] as const) {
  test.describe(`404 page at ${viewport.name}px`, () => {
    test.use({
      viewport: { width: viewport.width, height: viewport.height },
    });

    test('shows recovery links, shared chrome, and no overflow', async ({
      page,
    }) => {
      await openNotFound(page);

      await expect(page.locator('header.site-header')).toBeVisible();
      await expect(page.locator('footer.site-footer')).toBeVisible();
      await expect(page.locator('[data-etsy-trademark-notice]')).toHaveText(
        "The term 'Etsy' is a trademark of Etsy, Inc. This Application uses Etsy's API, but is not endorsed or certified by Etsy.",
      );
      await expect(
        page.getByRole('navigation', { name: 'Legal' }).getByRole('link', {
          name: 'Terms',
        }),
      ).toBeVisible();
      await expect(
        page.getByRole('navigation', { name: 'Legal' }).getByRole('link', {
          name: 'Privacy',
        }),
      ).toBeVisible();

      const collections = page.getByRole('navigation', { name: 'Collections' });
      await expect(collections.getByRole('link', { name: 'Mugs →' })).toHaveAttribute(
        'href',
        '/mugs/',
      );
      await expect(collections.getByRole('link', { name: 'Cups →' })).toHaveAttribute(
        'href',
        '/cups/',
      );
      await expect(
        collections.getByRole('link', { name: 'Plates →' }),
      ).toHaveAttribute('href', '/plates/');

      const shop = page
        .locator('main')
        .getByRole('link', { name: /Visit Etsy Shop/ });
      await expect(shop).toHaveAttribute('href', 'https://karaftart.etsy.com');
      await expect(shop).toHaveAttribute('target', '_blank');
      await expect(shop).toHaveAttribute('rel', 'noopener');

      await expectNoHorizontalOverflow(page);
    });

    test('standalone links and buttons keep a 44px hit area', async ({
      page,
    }) => {
      await openNotFound(page);

      const collections = page.getByRole('navigation', { name: 'Collections' });
      await expectHitArea(collections.getByRole('link', { name: 'Mugs →' }));
      await expectHitArea(collections.getByRole('link', { name: 'Cups →' }));
      await expectHitArea(collections.getByRole('link', { name: 'Plates →' }));
      await expectHitArea(
        collections.getByRole('link', { name: 'Back to Karaft Art →' }),
      );
      await expectHitArea(
        page.locator('main').getByRole('link', { name: /Visit Etsy Shop/ }),
      );
      await expectHitArea(
        page.getByRole('link', { name: 'Karaft Art home' }).first(),
      );
      await expectHitArea(
        page.getByRole('navigation', { name: 'Legal' }).getByRole('link', {
          name: 'Terms',
        }),
      );
      await expectHitArea(
        page.getByRole('navigation', { name: 'Legal' }).getByRole('link', {
          name: 'Privacy',
        }),
      );

      if (viewport.width >= 900) {
        await expectHitArea(
          page
            .getByRole('navigation', { name: 'Primary' })
            .getByRole('link', { name: 'Mugs' }),
        );
        await expectHitArea(
          page.getByRole('link', { name: /Visit Etsy Shop/ }).first(),
        );
      } else {
        await expectHitArea(page.locator('summary.site-header__toggle'));
      }
    });

    test('shows a visible focus ring on a recovery link', async ({ page }) => {
      await openNotFound(page);
      const mugs = page
        .getByRole('navigation', { name: 'Collections' })
        .getByRole('link', { name: 'Mugs →' });
      await mugs.focus();
      await expect(mugs).toBeFocused();
      await expect(mugs).toHaveCSS('outline-style', 'solid');
      await expect(mugs).toHaveCSS('outline-width', '2px');
    });

    test(`screenshot at ${viewport.name}px`, async ({ page }) => {
      mkdirSync(screenshotDir, { recursive: true });
      await openNotFound(page);
      await page.screenshot({
        path: `${screenshotDir}/not-found-${viewport.name}.png`,
        fullPage: true,
      });
    });
  });
}
