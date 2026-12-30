import { mkdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const screenshotDir = process.env.SANDBOX_SCREENSHOT_DIR ?? 'test-results';

test.describe('component sandbox', () => {
  for (const viewport of [
    { name: '1440', width: 1440, height: 900 },
    { name: '390', width: 390, height: 844 },
  ] as const) {
    test(`shows PDF p.11 states at ${viewport.name}px`, async ({ page }) => {
      mkdirSync(screenshotDir, { recursive: true });
      await page.setViewportSize({
        width: viewport.width,
        height: viewport.height,
      });
      await page.goto('/_sandbox/');

      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        'Component states',
      );
      await expect(page.locator('[data-button-state="default"]')).toBeVisible();
      await expect(page.locator('[data-button-state="hover"]')).toBeVisible();
      await expect(page.locator('[data-button-state="focus"]')).toBeVisible();
      await expect(page.locator('[data-sandbox-card="default"]')).toBeVisible();
      await expect(page.locator('[data-sandbox-card="hover"]')).toBeVisible();
      await expect(page.locator('[data-sandbox-card="sold-out"]')).toContainText(
        'Sold Out',
      );
      await expect(page.locator('[data-sandbox-media="three-two"]')).toBeVisible();
      await expect(page.locator('[data-sandbox-media="contained"]')).toBeVisible();
      await expect(page.locator('[data-sandbox-faq="states"] details').first()).toHaveAttribute(
        'open',
        '',
      );
      await expect(page.locator('[data-legal-state="current"] a[href="/terms/"]')).toHaveAttribute(
        'aria-current',
        'page',
      );
      await expect(
        page.locator('[data-legal-state="hover"] .site-footer__legal a').first(),
      ).toHaveCSS('color', 'rgb(142, 68, 44)');
      await expect(page.locator('[data-sandbox-card="sold-out"] .small-accent')).toHaveCSS(
        'color',
        'rgb(142, 68, 44)',
      );
      await expect(page.locator('[data-etsy-trademark-notice]').last()).toContainText(
        "The term 'Etsy' is a trademark of Etsy, Inc.",
      );
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
        'content',
        'noindex',
      );

      const menu = page.locator('[data-sandbox-menu="open"] details');
      await expect(menu).toHaveAttribute('open', '');
      await expect(
        page.locator('[data-sandbox-menu="open"] #sandbox-mobile-menu'),
      ).toBeVisible();

      const frames = page.locator('.media-frame:visible');
      const frameCount = await frames.count();
      expect(frameCount).toBeGreaterThan(0);
      for (let index = 0; index < frameCount; index += 1) {
        const box = await frames.nth(index).boundingBox();
        expect(box).toBeTruthy();
        if (!box || box.height === 0) {
          throw new Error('Visible media frame has no box');
        }
        expect(box.width / box.height).toBeGreaterThan(1.45);
        expect(box.width / box.height).toBeLessThan(1.55);
      }

      const overflow = await page.evaluate(() => {
        const doc = document.documentElement;
        return doc.scrollWidth - doc.clientWidth;
      });
      expect(overflow).toBeLessThanOrEqual(1);

      await page.screenshot({
        path: `${screenshotDir}/sandbox-${viewport.name}.png`,
        fullPage: true,
      });
    });
  }
});
