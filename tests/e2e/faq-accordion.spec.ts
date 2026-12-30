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

type Box = { top: number; right: number; bottom: number; left: number };

function boxesIntersect(a: Box, b: Box): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

async function measureOpenFocusClearance(page: Page): Promise<{
  outline: Box;
  firstLine: Box;
  answerPaddingTop: number;
}> {
  return page.evaluate(() => {
    const details = document.querySelector<HTMLDetailsElement>(
      '[data-faq-accordion] details.faq__item[open]',
    );
    const summary = details?.querySelector('summary');
    const answer = details?.querySelector('.faq__answer');
    if (!details || !summary || !answer) {
      throw new Error('Expected an open FAQ item with a summary and answer');
    }

    const style = getComputedStyle(summary);
    const outlineWidth = Number.parseFloat(style.outlineWidth);
    const outlineOffset = Number.parseFloat(style.outlineOffset);
    const summaryRect = summary.getBoundingClientRect();
    const outline = {
      top: summaryRect.top - outlineOffset - outlineWidth,
      right: summaryRect.right + outlineOffset + outlineWidth,
      bottom: summaryRect.bottom + outlineOffset + outlineWidth,
      left: summaryRect.left - outlineOffset - outlineWidth,
    };

    const range = document.createRange();
    range.selectNodeContents(answer);
    const firstLine = range.getClientRects()[0];
    if (!firstLine) {
      throw new Error('Expected the open FAQ answer to have a first line');
    }

    return {
      outline,
      firstLine: {
        top: firstLine.top,
        right: firstLine.right,
        bottom: firstLine.bottom,
        left: firstLine.left,
      },
      answerPaddingTop: Number.parseFloat(getComputedStyle(answer).paddingTop),
    };
  });
}

test.describe('FAQ accordion focus ring clearance', () => {
  test.use({ javaScriptEnabled: true });

  for (const viewport of [
    { name: '1440', width: 1440, height: 900 },
    { name: '390', width: 390, height: 844 },
  ] as const) {
    test(`keeps the open FAQ focus ring off the answer at ${viewport.name}px`, async ({
      page,
    }) => {
      await page.setViewportSize({
        width: viewport.width,
        height: viewport.height,
      });
      await page.goto('/_styleguide/');

      const details = page.locator('[data-faq-accordion] details.faq__item').first();
      const summary = details.locator('summary');
      await summary.focus();
      if ((await details.getAttribute('open')) === null) {
        await page.keyboard.press('Enter');
      }
      await expect(details).toHaveAttribute('open', '');
      await summary.focus();
      await expect(summary).toBeFocused();

      const { outline, firstLine, answerPaddingTop } =
        await measureOpenFocusClearance(page);

      expect(answerPaddingTop).toBeGreaterThanOrEqual(8);
      expect(outline.bottom).toBeLessThanOrEqual(firstLine.top);
      expect(boxesIntersect(outline, firstLine)).toBe(false);
    });
  }
});
