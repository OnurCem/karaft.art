import { mkdirSync } from 'node:fs';
import { expect, test, type Locator } from '@playwright/test';

async function expectHitArea(locator: Locator): Promise<void> {
  const box = await locator.boundingBox();
  expect(box, 'expected a visible hit area').toBeTruthy();
  expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
}

const screenshotDir = process.env.HOME_SCREENSHOT_DIR ?? 'test-results';

for (const viewport of [
  { name: '1440', width: 1440, height: 900, collectionColumns: 3, kilnColumns: 3 },
  { name: '390', width: 390, height: 844, collectionColumns: 1, kilnColumns: 2 },
] as const) {
  test.describe(`home page at ${viewport.name}px`, () => {
    test.use({
      viewport: { width: viewport.width, height: viewport.height },
    });

    test(`smoke: hero, collections, kiln, studio teaser, and no overflow`, async ({
      page,
    }) => {
      await page.goto('/');

      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        'Wheel-thrown stoneware for everyday rituals.',
      );
      await expect(
        page.getByRole('link', { name: 'Explore the Collection' }),
      ).toHaveAttribute('href', '/mugs/');
      await expect(
        page.getByRole('heading', { name: 'Shop by collection' }),
      ).toBeVisible();
      await expect(page.locator('[data-collection-card]')).toHaveCount(3);
      await expect(
        page.getByRole('heading', { name: 'Fresh from the kiln' }),
      ).toBeVisible();
      await expect(
        page.locator('[data-fresh-from-kiln] [data-product-card]'),
      ).toHaveCount(6);
      await expect(
        page.getByRole('heading', { name: 'Made slowly, used every day.' }),
      ).toBeVisible();
      await expect(
        page.getByRole('link', { name: 'Visit the studio →' }),
      ).toHaveAttribute('href', '/studio-and-care/');
      await expect(page.locator('[data-etsy-trademark-notice]')).toContainText(
        "The term 'Etsy' is a trademark of Etsy, Inc.",
      );
      await expect(page.locator('[data-piece-slug="synthetic-mature-cup"]')).toHaveCount(
        0,
      );

      const standaloneLinks = page.locator('main a[href]');
      const standaloneCount = await standaloneLinks.count();
      expect(standaloneCount).toBeGreaterThan(0);
      for (let index = 0; index < standaloneCount; index += 1) {
        await expectHitArea(standaloneLinks.nth(index));
      }
      await expectHitArea(page.getByRole('link', { name: 'Visit the studio →' }));
      await expectHitArea(
        page.getByRole('link', { name: 'Explore the Collection' }),
      );

      const eager = page.locator('img:not([loading="lazy"])');
      await expect(eager).toHaveCount(1);
      await expect(eager).toHaveAttribute('loading', 'eager');

      const frames = page.locator('.media-frame');
      const frameCount = await frames.count();
      expect(frameCount).toBeGreaterThan(0);
      for (let index = 0; index < frameCount; index += 1) {
        const box = await frames.nth(index).boundingBox();
        expect(box).toBeTruthy();
        if (!box || box.height === 0) {
          throw new Error('Home media frame has no box');
        }
        expect(box.width / box.height).toBeGreaterThan(1.45);
        expect(box.width / box.height).toBeLessThan(1.55);
      }

      const collectionColumns = await page
        .locator('.home-collections__grid')
        .evaluate(
          (grid) => getComputedStyle(grid).gridTemplateColumns.split(' ').length,
        );
      expect(collectionColumns).toBe(viewport.collectionColumns);

      const kilnColumns = await page
        .locator('.home-kiln__grid')
        .evaluate(
          (grid) => getComputedStyle(grid).gridTemplateColumns.split(' ').length,
        );
      expect(kilnColumns).toBe(viewport.kilnColumns);

      const overflow = await page.evaluate(() => {
        const doc = document.documentElement;
        return doc.scrollWidth - doc.clientWidth;
      });
      expect(overflow).toBeLessThanOrEqual(1);
    });

    test(`screenshot at ${viewport.name}px`, async ({ page }) => {
      mkdirSync(screenshotDir, { recursive: true });
      await page.goto('/');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        'Wheel-thrown stoneware for everyday rituals.',
      );
      const pageHeight = await page.evaluate(() => document.body.scrollHeight);
      for (let offset = 0; offset < pageHeight; offset += 600) {
        await page.evaluate((top) => window.scrollTo(0, top), offset);
      }
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.locator('img').evaluateAll((images) =>
        Promise.all(
          images.map((image) =>
            image instanceof HTMLImageElement
              ? image.decode().catch(() => undefined)
              : undefined,
          ),
        ),
      );
      await page.screenshot({
        path: `${screenshotDir}/home-${viewport.name}.png`,
        fullPage: true,
      });
    });
  });
}
