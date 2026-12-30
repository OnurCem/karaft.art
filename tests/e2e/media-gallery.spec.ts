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

  throw new Error('Could not reach the gallery radio with Tab');
}

async function expectPanelVisible(gallery: Locator, index: number): Promise<void> {
  const panels = gallery.locator('[data-gallery-panel]');
  const count = await panels.count();
  for (let panelIndex = 0; panelIndex < count; panelIndex += 1) {
    const panel = panels.nth(panelIndex);
    if (panelIndex === index) {
      await expect(panel).toBeVisible();
    } else {
      await expect(panel).toBeHidden();
    }
  }
}

async function frameRatio(frame: Locator): Promise<number> {
  const box = await frame.boundingBox();
  if (!box || box.height === 0) {
    throw new Error('Expected the media frame to have a layout box');
  }
  return box.width / box.height;
}

test.describe('MediaGallery without JavaScript', () => {
  test('switches every frame by keyboard on a fixture piece with video', async ({
    page,
  }) => {
    await page.goto('/_sandbox/gallery/');

    const gallery = page.locator(
      '[data-sandbox-gallery="with-video"] [data-media-gallery]',
    );
    const radios = gallery.locator('input[type="radio"]');
    await expect(radios).toHaveCount(5);
    await expect(gallery.locator('video')).toHaveAttribute('preload', 'none');
    await expect(gallery.locator('[data-gallery-kind="video"]')).toHaveCount(2);

    await tabTo(page, radios.first());
    await expect(radios.first()).toBeFocused();
    await expect(radios.first()).toBeChecked();
    await expectPanelVisible(gallery, 0);

    for (let index = 1; index < 5; index += 1) {
      await page.keyboard.press('ArrowRight');
      await expect(radios.nth(index)).toBeFocused();
      await expect(radios.nth(index)).toBeChecked();
      await expectPanelVisible(gallery, index);
    }

    await expect(gallery.locator('[data-gallery-panel="4"] video')).toBeVisible();
  });

  test('renders no video control for a piece without video', async ({ page }) => {
    await page.goto('/_sandbox/gallery/');

    const gallery = page.locator(
      '[data-sandbox-gallery="without-video"] [data-media-gallery]',
    );
    await expect(gallery.locator('video')).toHaveCount(0);
    await expect(gallery.locator('[data-gallery-kind="video"]')).toHaveCount(0);
    await expect(gallery.getByText('Play video')).toHaveCount(0);
    await expect(gallery.locator('input[type="radio"]')).toHaveCount(4);
  });

  test('keeps mobile thumbnail buttons at least 44 by 44 pixels', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/_sandbox/gallery/');

    const thumbs = page.locator(
      '[data-sandbox-gallery="with-video"] .media-gallery__thumb',
    );
    await expect(thumbs).toHaveCount(5);

    for (let index = 0; index < 5; index += 1) {
      const box = await thumbs.nth(index).boundingBox();
      expect(box).toBeTruthy();
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
  });

  test('keeps the main frame at 3:2 with the 4:3 fixture', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/_sandbox/gallery/');

    const frame = page.locator(
      '[data-sandbox-gallery="four-three"] [data-gallery-panel="0"]',
    );
    await expect(frame).toBeVisible();
    const image = frame.locator('img');
    await expect(image).toHaveAttribute('width', '1200');
    await expect(image).toHaveAttribute('height', '900');

    const ratio = await frameRatio(frame);
    expect(ratio).toBeGreaterThan(1.48);
    expect(ratio).toBeLessThan(1.52);

    const objectFit = await image.evaluate(
      (element) => getComputedStyle(element).objectFit,
    );
    expect(objectFit).toBe('contain');
  });
});
