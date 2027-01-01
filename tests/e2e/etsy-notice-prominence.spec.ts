import { expect, test, type Page } from '@playwright/test';
import { ETSY_TRADEMARK_NOTICE } from '../../src/lib/site';

const NOTICE_COLOR = 'rgb(31, 29, 26)';
const FOOTER_SURFACE = 'rgb(242, 237, 228)';

const PAGES = [
  '/',
  '/mugs/',
  '/terms/',
  '/privacy/',
  '/pieces/speckled-latte-mug/',
] as const;

async function noticeIsEffectivelyVisible(page: Page): Promise<boolean> {
  return page.locator('[data-etsy-trademark-notice]').evaluate((element) => {
    let current: Element | null = element;
    while (current) {
      const style = getComputedStyle(current);
      if (style.display === 'none') {
        return false;
      }
      if (style.visibility === 'hidden' || style.visibility === 'collapse') {
        return false;
      }
      if (style.contentVisibility === 'hidden') {
        return false;
      }
      if (Number(style.opacity) < 1) {
        return false;
      }
      current = current.parentElement;
    }
    const box = element.getBoundingClientRect();
    return box.width > 0 && box.height > 0;
  });
}

async function expectProminentNotice(page: Page): Promise<void> {
  const notice = page.locator('[data-etsy-trademark-notice]');
  await notice.scrollIntoViewIfNeeded();
  await expect(notice).toBeVisible();
  expect(await noticeIsEffectivelyVisible(page)).toBe(true);
  await expect(notice).toHaveText(ETSY_TRADEMARK_NOTICE);
  await expect(notice).toHaveCSS('font-size', '16px');
  await expect(notice).toHaveCSS('line-height', '24px');
  await expect(notice).toHaveCSS('color', NOTICE_COLOR);
  await expect(notice).toHaveCSS('opacity', '1');
  await expect(notice).toHaveCSS('visibility', 'visible');
  await expect(page.locator('footer.site-footer')).toHaveCSS(
    'background-color',
    FOOTER_SURFACE,
  );

  const box = await notice.boundingBox();
  expect(box, 'notice should occupy space on the page').toBeTruthy();
  expect(box?.width ?? 0).toBeGreaterThan(0);
  expect(box?.height ?? 0).toBeGreaterThan(0);
}

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const) {
  test(`footer trademark notice stays prominent at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);

    for (const path of PAGES) {
      await page.goto(path);
      await expectProminentNotice(page);
    }

    const notFound = await page.goto('/this-page-is-not-on-karaft/');
    expect(notFound?.status()).toBe(404);
    await expectProminentNotice(page);
  });
}

test('fails when a parent footer is nearly transparent', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expectProminentNotice(page);

  await page.locator('footer.site-footer').evaluate((footer) => {
    (footer as HTMLElement).style.opacity = '0.05';
  });

  expect(await noticeIsEffectivelyVisible(page)).toBe(false);
});
