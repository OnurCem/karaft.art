import { expect, test } from '@playwright/test';

const widths = [
  { name: '1440', width: 1440, height: 900 },
  { name: '390', width: 390, height: 844 },
] as const;

for (const viewport of widths) {
  test(`View Similar hit area is at least 44px tall at ${viewport.name}px`, async ({
    page,
  }) => {
    await page.setViewportSize({
      width: viewport.width,
      height: viewport.height,
    });
    await page.goto('/_sandbox/cards/');

    const similar = page
      .locator('[data-sandbox-card="sold-out"]')
      .getByRole('link', { name: 'View Similar →' });
    await expect(similar).toBeVisible();

    const box = await similar.boundingBox();
    expect(box, 'View Similar link should have a layout box').toBeTruthy();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(box!.width).toBeGreaterThanOrEqual(44);
  });
}
