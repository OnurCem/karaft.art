import { expect, test, type Locator, type Page } from '@playwright/test';

const MUTED = 'rgb(107, 101, 94)';

interface ComputedLabel {
  color: string;
  fontSize: string;
  lineHeight: string;
  textDecorationLine: string;
  cursor: string;
  height: number;
}

async function computedLabel(locator: Locator): Promise<ComputedLabel> {
  return locator.evaluate((node) => {
    const style = getComputedStyle(node);
    return {
      color: style.color,
      fontSize: style.fontSize,
      lineHeight: style.lineHeight,
      textDecorationLine: style.textDecorationLine,
      cursor: style.cursor,
      height: node.getBoundingClientRect().height,
    };
  });
}

async function expectInertLabel(locator: Locator): Promise<ComputedLabel> {
  await expect(locator).toBeVisible();
  const before = await computedLabel(locator);
  expect(before.color).toBe(MUTED);
  expect(before.textDecorationLine).toBe('none');
  expect(before.cursor).toBe('default');

  await locator.hover();
  const after = await computedLabel(locator);
  expect(after.color).toBe(MUTED);
  expect(after.textDecorationLine).toBe('none');
  expect(after.cursor).toBe('default');
  return before;
}

async function openHome(page: Page, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 900 });
  await page.goto('/');
}

test('preview inert shop labels are muted and keep the live footer type', async ({
  page,
}) => {
  await openHome(page, 1440);

  await expectInertLabel(page.locator('[data-preview-inert="header-desktop"]'));

  const liveFooterLink = page
    .locator('.site-footer__list a')
    .filter({ hasText: 'Instagram' });
  const inertFooter = page.locator('[data-preview-inert="footer"]');
  const live = await computedLabel(liveFooterLink);
  const inert = await expectInertLabel(inertFooter);

  expect(inert.fontSize).toBe(live.fontSize);
  expect(inert.lineHeight).toBe(live.lineHeight);
  expect(inert.height).toBe(live.height);
  expect(inert.fontSize).toBe('16px');
  expect(inert.lineHeight).toBe('24px');

  await openHome(page, 390);
  await page.locator('summary.site-header__toggle').click();
  await expectInertLabel(page.locator('[data-preview-inert="header-mobile"]'));
});
