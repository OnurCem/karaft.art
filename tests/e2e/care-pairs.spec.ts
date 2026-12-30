import { expect, test } from '@playwright/test';

test.describe('PairsWith keyboard reachability', () => {
  test('reaches every pair card with the keyboard at 390 px', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/_sandbox/care-pairs/');

    const pairs = page.locator(
      '[data-sandbox-pairs="sold-out-top-up"] [data-pairs-with]',
    );
    await expect(pairs).toBeVisible();

    const cards = pairs.locator('[data-product-card] a');
    await expect(cards).toHaveCount(3);

    await pairs.locator('.pairs-with__browse').focus();
    for (let index = 0; index < 3; index += 1) {
      const card = cards.nth(index);
      await page.keyboard.press('Tab');
      await expect(card).toBeFocused();
      await expect(card).toBeVisible();
      const fullyVisible = await card.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        return rect.left >= 0 && rect.right <= window.innerWidth;
      });
      expect(fullyVisible).toBe(true);

      const ringClear = await card.evaluate((element) => {
        const row = element.closest('.pairs-with__row');
        if (!(row instanceof HTMLElement)) {
          return false;
        }
        const cardRect = element.getBoundingClientRect();
        const rowRect = row.getBoundingClientRect();
        const ring = 6;
        return (
          cardRect.top - ring >= rowRect.top &&
          cardRect.bottom + ring <= rowRect.bottom &&
          cardRect.left - ring >= rowRect.left &&
          cardRect.right + ring <= rowRect.right
        );
      });
      expect(ringClear).toBe(true);
    }

    const row = pairs.locator('.pairs-with__row');
    const overflowX = await row.evaluate(
      (element) => getComputedStyle(element).overflowX,
    );
    expect(overflowX).toBe('auto');
    const snap = await row.evaluate(
      (element) => getComputedStyle(element).scrollSnapType,
    );
    expect(snap).toContain('mandatory');
  });
});
