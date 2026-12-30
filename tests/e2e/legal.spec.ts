import { expect, test, type Locator } from '@playwright/test';

async function expectHitArea(locator: Locator): Promise<void> {
  const box = await locator.boundingBox();
  expect(box, 'expected a visible hit area').toBeTruthy();
  expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
}

test('terms and privacy pages open from the footer and mark the current link', async ({
  page,
}) => {
  await page.goto('/');

  const legalNav = page.getByRole('navigation', { name: 'Legal' });
  await expect(legalNav.getByRole('link', { name: 'Terms' })).toBeVisible();
  await expect(legalNav.getByRole('link', { name: 'Privacy' })).toBeVisible();

  await legalNav.getByRole('link', { name: 'Terms' }).click();
  await expect(page).toHaveURL(/\/terms\/$/);
  await expect(page.locator('header.site-header')).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Karaft Art home' }).first(),
  ).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Terms of use',
  );
  await expect(page.getByText('Draft — pending approval')).toBeVisible();
  await expect(
    page.getByRole('navigation', { name: 'Legal' }).getByRole('link', {
      name: 'Terms',
    }),
  ).toHaveAttribute('aria-current', 'page');

  await page
    .getByRole('navigation', { name: 'Legal' })
    .getByRole('link', { name: 'Privacy' })
    .click();
  await expect(page).toHaveURL(/\/privacy\/$/);
  await expect(page.locator('header.site-header')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Privacy policy',
  );
  await expect(
    page.getByRole('navigation', { name: 'Legal' }).getByRole('link', {
      name: 'Privacy',
    }),
  ).toHaveAttribute('aria-current', 'page');
});

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const) {
  test(`legal page standalone links keep a 44px hit area at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);

    for (const path of ['/terms/', '/privacy/'] as const) {
      await page.goto(path);
      await expectHitArea(
        page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', {
          name: 'Home',
        }),
      );
      await expectHitArea(page.locator('.legal-page__related a'));

      const runningTextLink = page.locator('.legal-prose p a[href]').first();
      await expect(runningTextLink).toBeVisible();
      await expect(runningTextLink).toHaveCSS('display', 'inline');
    }
  });
}
