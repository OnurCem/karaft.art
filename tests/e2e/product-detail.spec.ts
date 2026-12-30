import { mkdirSync } from 'node:fs';
import { expect, test, type Locator } from '@playwright/test';

async function expectHitArea(locator: Locator): Promise<void> {
  const box = await locator.boundingBox();
  expect(box, 'expected a visible hit area').toBeTruthy();
  expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
}

const screenshotDir =
  process.env.PRODUCT_SCREENSHOT_DIR ?? 'test-results';

const availablePath = '/pieces/speckled-latte-mug/';
const soldOutPath = '/pieces/olive-dip-mug/';

for (const viewport of [
  { name: '1440', width: 1440, height: 900 },
  { name: '390', width: 390, height: 844 },
] as const) {
  test.describe(`product detail at ${viewport.name}px`, () => {
    test.use({
      viewport: { width: viewport.width, height: viewport.height },
    });

    test('available piece smoke: gallery, price, Etsy CTA, subtitle, tagline, and no overflow', async ({
      page,
    }) => {
      await page.goto(availablePath);

      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        'Speckled Latte Mug',
      );
      await expect(page.locator('[data-product-subtitle]')).toBeVisible();
      await expect(page.locator('[data-product-subtitle]')).toHaveText(
        'Oat Speckle · 350 ml / 11.8 US fl oz',
      );
      await expect(page.locator('[data-product-tagline]')).toBeVisible();
      await expect(page.locator('[data-product-price]')).toHaveText('$42');
      await expect(page.locator('[data-product-pill]')).toHaveText(
        '• In Stock on Etsy',
      );

      const buy = page.locator('[data-product-cta] a');
      await expect(buy).toHaveAttribute(
        'href',
        'https://karaftart.etsy.com/listing/9000000001/speckled-latte-mug',
      );
      await expect(buy).toHaveAttribute('target', '_blank');
      await expect(buy).toHaveAttribute('rel', 'noopener');
      await expect(buy).toContainText('Buy on Etsy');

      await expect(page.locator('[data-media-gallery]')).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Story & feel' })).toBeVisible();
      await expect(
        page.getByRole('heading', { name: 'Specifications' }),
      ).toBeVisible();
      await expect(page.locator('[data-care-strip]')).toBeVisible();
      await expect(page.locator('[data-pairs-with]')).toBeVisible();
      await expect(page.locator('[data-etsy-trademark-notice]')).toContainText(
        "The term 'Etsy' is a trademark of Etsy, Inc.",
      );

      const galleryFrame = page.locator(
        '[data-media-gallery] .media-gallery__panel .media-frame, [data-media-gallery] .media-frame',
      ).first();
      const galleryBox = await galleryFrame.boundingBox();
      expect(galleryBox).toBeTruthy();
      if (!galleryBox || galleryBox.height === 0) {
        throw new Error('Product gallery frame has no box');
      }
      expect(galleryBox.width / galleryBox.height).toBeGreaterThan(1.45);
      expect(galleryBox.width / galleryBox.height).toBeLessThan(1.55);

      const pairFrames = page.locator('[data-pairs-with] .media-frame');
      const pairCount = await pairFrames.count();
      expect(pairCount).toBeGreaterThan(0);
      for (let index = 0; index < pairCount; index += 1) {
        const box = await pairFrames.nth(index).boundingBox();
        expect(box).toBeTruthy();
        if (!box || box.height === 0) {
          throw new Error('PairsWith media frame has no box');
        }
        expect(box.width / box.height).toBeGreaterThan(1.45);
        expect(box.width / box.height).toBeLessThan(1.55);
      }

      const breadcrumb = page.getByRole('navigation', { name: 'Breadcrumb' });
      await expectHitArea(breadcrumb.getByRole('link', { name: 'Home' }));
      await expectHitArea(breadcrumb.getByRole('link', { name: 'Mugs' }));

      if (viewport.width >= 900) {
        await expect(
          page.getByRole('navigation', { name: 'Primary' }).getByRole('link', {
            name: 'Mugs',
          }),
        ).toHaveAttribute('aria-current', 'page');
        const info = page.locator('.product-page__info');
        const infoBox = await info.boundingBox();
        const ctaBox = await buy.boundingBox();
        expect(infoBox).toBeTruthy();
        expect(ctaBox).toBeTruthy();
        if (infoBox && ctaBox) {
          expect(ctaBox.width).toBeGreaterThan(infoBox.width * 0.95);
        }
      } else {
        const ctaBox = await buy.boundingBox();
        expect(ctaBox).toBeTruthy();
        if (ctaBox) {
          expect(ctaBox.width).toBeGreaterThan(viewport.width * 0.8);
        }
      }

      const overflow = await page.evaluate(() => {
        const doc = document.documentElement;
        return doc.scrollWidth - doc.clientWidth;
      });
      expect(overflow).toBeLessThanOrEqual(1);
    });

    test('sold-out piece smoke: View Similar to the category and no Buy link', async ({
      page,
    }) => {
      await page.goto(soldOutPath);

      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        'Olive Dip Mug',
      );
      await expect(page.locator('[data-product-sold-out]')).toHaveText('Sold Out');
      await expect(page.locator('[data-product-sold-out]')).toHaveCSS(
        'color',
        'rgb(142, 68, 44)',
      );
      await expect(page.locator('[data-product-subtitle]')).toBeVisible();
      await expect(page.locator('[data-product-tagline]')).toBeVisible();

      const breadcrumb = page.getByRole('navigation', { name: 'Breadcrumb' });
      await expectHitArea(breadcrumb.getByRole('link', { name: 'Home' }));
      await expectHitArea(breadcrumb.getByRole('link', { name: 'Mugs' }));

      const similar = page.locator('[data-product-cta] a');
      await expect(similar).toHaveText('View Similar →');
      await expect(similar).toHaveAttribute('href', '/mugs/');
      await expect(page.getByRole('link', { name: /Buy on Etsy/i })).toHaveCount(0);
      await expect(page.locator('[data-product-pill]')).toHaveCount(0);
    });

    test(`screenshots at ${viewport.name}px`, async ({ page }) => {
      mkdirSync(screenshotDir, { recursive: true });

      await page.goto(availablePath);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        'Speckled Latte Mug',
      );
      await page.screenshot({
        path: `${screenshotDir}/product-available-${viewport.name}.png`,
        fullPage: true,
      });

      await page.goto(soldOutPath);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        'Olive Dip Mug',
      );
      await page.screenshot({
        path: `${screenshotDir}/product-sold-out-${viewport.name}.png`,
        fullPage: true,
      });
    });
  });
}
