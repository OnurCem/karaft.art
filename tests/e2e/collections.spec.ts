import { mkdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const screenshotDir =
  process.env.COLLECTION_SCREENSHOT_DIR ?? '/opt/cursor/artifacts';

const collections = [
  {
    path: '/mugs/',
    heading: 'Handmade stoneware mugs',
    count: '3 pieces',
    nav: 'Mugs',
  },
  {
    path: '/cups/',
    heading: 'Handmade stoneware cups',
    count: '5 pieces',
    nav: 'Cups',
  },
  {
    path: '/plates/',
    heading: 'Handmade stoneware plates',
    count: '2 pieces',
    nav: 'Plates',
  },
] as const;

for (const viewport of [
  { name: '1440', width: 1440, height: 900, columns: 3 },
  { name: '390', width: 390, height: 844, columns: 2 },
] as const) {
  test.describe(`collection pages at ${viewport.name}px`, () => {
    test.use({
      viewport: { width: viewport.width, height: viewport.height },
    });

    for (const collection of collections) {
      test(`${collection.path} smoke: heading, grid, count, FAQ, and no overflow`, async ({
        page,
      }) => {
        await page.goto(collection.path);

        await expect(page.getByRole('heading', { level: 1 })).toHaveText(
          collection.heading,
        );
        await expect(page.locator('[data-piece-count]')).toHaveText(
          collection.count,
        );
        await expect(page.locator('[data-collection-grid] [data-product-card]')).toHaveCount(
          Number.parseInt(collection.count, 10),
        );
        await expect(page.locator('[data-buying-guide]')).toBeVisible();
        await expect(page.locator('[data-faq-accordion]')).toBeVisible();
        await expect(
          page.locator('[data-etsy-trademark-notice]'),
        ).toContainText("The term 'Etsy' is a trademark of Etsy, Inc.");

        if (viewport.width >= 900) {
          await expect(
            page
              .getByRole('navigation', { name: 'Primary' })
              .getByRole('link', { name: collection.nav }),
          ).toHaveAttribute('aria-current', 'page');
        }

        const frames = page.locator('[data-collection-grid] .media-frame');
        const frameCount = await frames.count();
        expect(frameCount).toBeGreaterThan(0);
        for (let index = 0; index < frameCount; index += 1) {
          const box = await frames.nth(index).boundingBox();
          expect(box).toBeTruthy();
          if (!box || box.height === 0) {
            throw new Error('Collection media frame has no box');
          }
          expect(box.width / box.height).toBeGreaterThan(1.45);
          expect(box.width / box.height).toBeLessThan(1.55);
        }

        const gridColumns = await page
          .locator('[data-collection-grid]')
          .evaluate((grid) => getComputedStyle(grid).gridTemplateColumns.split(' ').length);
        expect(gridColumns).toBe(viewport.columns);

        const overflow = await page.evaluate(() => {
          const doc = document.documentElement;
          return doc.scrollWidth - doc.clientWidth;
        });
        expect(overflow).toBeLessThanOrEqual(1);

        const soldOut = page.locator(
          '[data-product-card][data-availability="sold-out"]',
        );
        const soldOutCount = await soldOut.count();
        for (let index = 0; index < soldOutCount; index += 1) {
          const card = soldOut.nth(index);
          await expect(card.locator('.small-accent')).toHaveText('Sold Out');
          await expect(card.locator('.small-accent')).toHaveCSS(
            'color',
            'rgb(142, 68, 44)',
          );
          await expect(card.getByRole('link', { name: /Buy on Etsy/i })).toHaveCount(
            0,
          );
          await expect(card.getByRole('link', { name: /View Similar/i })).toHaveCount(
            0,
          );
        }
      });
    }

    test(`/mugs/ screenshot at ${viewport.name}px`, async ({ page }) => {
      mkdirSync(screenshotDir, { recursive: true });
      await page.goto('/mugs/');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        'Handmade stoneware mugs',
      );
      await page.screenshot({
        path: `${screenshotDir}/mugs-${viewport.name}.png`,
        fullPage: true,
      });
    });
  });
}
