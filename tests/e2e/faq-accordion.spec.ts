import { expect, test, type Locator, type Page } from '@playwright/test';

test.use({ javaScriptEnabled: false });

async function tabTo(page: Page, target: Locator): Promise<void> {
  for (let step = 0; step < 80; step += 1) {
    try {
      await expect(target).toBeFocused({ timeout: 50 });
      return;
    } catch {
      await page.keyboard.press('Tab');
    }
  }

  throw new Error('Could not reach the FAQ summary with Tab');
}

async function isOpen(details: Locator): Promise<boolean> {
  return (await details.getAttribute('open')) !== null;
}

async function toggleWithKey(
  page: Page,
  details: Locator,
  key: 'Enter' | 'Space',
): Promise<void> {
  const summary = details.locator('summary');
  const answer = details.locator('.faq__answer');
  const startedOpen = await isOpen(details);

  await tabTo(page, summary);
  await expect(summary).toBeFocused();

  await page.keyboard.press(key);
  if (startedOpen) {
    await expect(details).not.toHaveAttribute('open');
    await expect(answer).toBeHidden();
  } else {
    await expect(details).toHaveAttribute('open', '');
    await expect(answer).toBeVisible();
  }

  await page.keyboard.press(key);
  if (startedOpen) {
    await expect(details).toHaveAttribute('open', '');
    await expect(answer).toBeVisible();
  } else {
    await expect(details).not.toHaveAttribute('open');
    await expect(answer).toBeHidden();
  }
}

test.describe('FAQ accordion without JavaScript', () => {
  test('opens and closes each FAQ by keyboard', async ({ page }) => {
    await page.goto('/_styleguide/');

    const items = page.locator('[data-faq-accordion] details.faq__item');
    const count = await items.count();
    expect(count).toBeGreaterThan(0);

    for (let index = 0; index < count; index += 1) {
      const details = items.nth(index);
      await toggleWithKey(page, details, 'Enter');
      await toggleWithKey(page, details, 'Space');
    }
  });
});
