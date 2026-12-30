import { mkdirSync } from 'node:fs';
import { expect, test, type Locator } from '@playwright/test';

const screenshotDir = process.env.STUDIO_SCREENSHOT_DIR ?? 'test-results';

async function expectHitArea(locator: Locator): Promise<void> {
  const box = await locator.boundingBox();
  expect(box, 'expected a visible hit area').toBeTruthy();
  expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
}

for (const viewport of [
  { name: '1440', width: 1440, height: 900, narrativeColumns: 2, careColumns: 3 },
  { name: '390', width: 390, height: 844, narrativeColumns: 1, careColumns: 1 },
] as const) {
  test.describe(`Studio & Care at ${viewport.name}px`, () => {
    test.use({
      viewport: { width: viewport.width, height: viewport.height },
    });

    test('matches the board structure, 3:2 photo, and no overflow', async ({
      page,
    }) => {
      await page.goto('/studio-and-care/');

      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        'Studio & care',
      );
      await expect(
        page.getByRole('navigation', { name: 'Breadcrumb' }),
      ).toContainText('Home');
      await expect(
        page.getByRole('navigation', { name: 'Breadcrumb' }),
      ).toContainText('Studio & Care');
      await expect(
        page.getByRole('heading', { name: 'From the wheel to the kiln' }),
      ).toBeVisible();
      await expect(
        page.getByRole('heading', { name: 'Clay & glaze' }),
      ).toBeVisible();
      await expect(
        page.getByRole('heading', { name: 'Caring for stoneware' }),
      ).toBeVisible();
      await expect(page.locator('[data-studio-care-column]')).toHaveCount(3);
      await expect(page.locator('[data-etsy-trademark-notice]')).toContainText(
        "The term 'Etsy' is a trademark of Etsy, Inc.",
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

      if (viewport.width >= 900) {
        await expect(
          page
            .getByRole('navigation', { name: 'Primary' })
            .getByRole('link', { name: 'Studio & Care' }),
        ).toHaveAttribute('aria-current', 'page');
      } else {
        await page.locator('summary.site-header__toggle').click();
        await expect(
          page
            .locator('#mobile-menu')
            .getByRole('link', { name: 'Studio & Care' }),
        ).toHaveAttribute('aria-current', 'page');
        await page.locator('summary.site-header__toggle').click();
      }

      const frame = page.locator('[data-studio-photo]');
      await expect(frame).toBeVisible();
      const box = await frame.boundingBox();
      expect(box).toBeTruthy();
      if (!box || box.height === 0) {
        throw new Error('Studio photo frame has no box');
      }
      expect(box.width / box.height).toBeGreaterThan(1.45);
      expect(box.width / box.height).toBeLessThan(1.55);

      const image = frame.locator('img');
      await expect(image).toHaveAttribute('alt', /placeholder/i);
      await expect(image).toHaveCSS('object-fit', 'contain');

      const narrativeColumns = await page
        .locator('[data-studio-narrative]')
        .evaluate(
          (grid) =>
            getComputedStyle(grid).gridTemplateColumns.split(' ').length,
        );
      expect(narrativeColumns).toBe(viewport.narrativeColumns);

      const careColumns = await page
        .locator('.studio-care__list')
        .evaluate(
          (grid) =>
            getComputedStyle(grid).gridTemplateColumns.split(' ').length,
        );
      expect(careColumns).toBe(viewport.careColumns);

      const overflow = await page.evaluate(() => {
        const doc = document.documentElement;
        return doc.scrollWidth - doc.clientWidth;
      });
      expect(overflow).toBeLessThanOrEqual(1);

      if (viewport.width >= 1440) {
        const headingLines = await page
          .locator('[data-studio-narrative] h2')
          .evaluateAll((headings) =>
            headings.map((heading) => {
              const style = getComputedStyle(heading);
              const lineHeight = Number.parseFloat(style.lineHeight);
              return heading.getBoundingClientRect().height / lineHeight;
            }),
          );
        for (const lines of headingLines) {
          expect(lines).toBeLessThan(1.4);
        }
      }

      if (viewport.width <= 390) {
        const indent = await page
          .locator('[data-studio-care-column]')
          .first()
          .evaluate((item) => {
            const heading = item.querySelector('h3');
            const body = item.querySelector('.studio-care__body');
            if (!heading || !body) {
              return null;
            }
            return {
              headingLeft: heading.getBoundingClientRect().left,
              bodyLeft: body.getBoundingClientRect().left,
            };
          });
        expect(indent).toBeTruthy();
        expect(indent?.bodyLeft ?? 0).toBeGreaterThanOrEqual(
          (indent?.headingLeft ?? 0) - 1,
        );
      }
    });

    test('standalone links keep a 44px hit area', async ({ page }) => {
      await page.goto('/studio-and-care/');

      await expectHitArea(
        page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', {
          name: 'Home',
        }),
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

    test(`screenshot at ${viewport.name}px`, async ({ page }) => {
      mkdirSync(screenshotDir, { recursive: true });
      await page.goto('/studio-and-care/');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        'Studio & care',
      );
      await page.screenshot({
        path: `${screenshotDir}/studio-and-care-${viewport.name}.png`,
        fullPage: true,
      });
    });
  });
}
