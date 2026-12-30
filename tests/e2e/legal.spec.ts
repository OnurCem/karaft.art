import { expect, test } from '@playwright/test';

test('terms and privacy pages open from the footer and mark the current link', async ({
  page,
}) => {
  await page.goto('/');

  const legalNav = page.getByRole('navigation', { name: 'Legal' });
  await expect(legalNav.getByRole('link', { name: 'Terms' })).toBeVisible();
  await expect(legalNav.getByRole('link', { name: 'Privacy' })).toBeVisible();

  await legalNav.getByRole('link', { name: 'Terms' }).click();
  await expect(page).toHaveURL(/\/terms\/$/);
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
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Privacy policy',
  );
  await expect(
    page.getByRole('navigation', { name: 'Legal' }).getByRole('link', {
      name: 'Privacy',
    }),
  ).toHaveAttribute('aria-current', 'page');
});
