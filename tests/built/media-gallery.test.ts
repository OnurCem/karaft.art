import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'node-html-parser';
import { describe, expect, it } from 'vitest';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../..');
const distDir = join(repoRoot, 'dist');
const sandboxHtmlPath = join(distDir, '_sandbox', 'gallery', 'index.html');
const sitemapPath = join(distDir, 'sitemap-0.xml');

function collectCss(directory: string): string {
  const entries = readdirSync(directory, { withFileTypes: true });
  return entries
    .map((entry) => {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        return collectCss(path);
      }
      return entry.name.endsWith('.css') ? readFileSync(path, 'utf8') : '';
    })
    .join('\n');
}

function readSandbox() {
  expect(
    existsSync(sandboxHtmlPath),
    'dist/_sandbox/gallery/index.html is missing; run npm run build',
  ).toBe(true);
  const html = readFileSync(sandboxHtmlPath, 'utf8');
  return { html, root: parse(html) };
}

describe('/_sandbox/gallery/ media gallery', () => {
  it('carries noindex and is omitted from the sitemap', () => {
    const { root } = readSandbox();
    expect(root.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe(
      'noindex',
    );
    expect(existsSync(sitemapPath)).toBe(true);
    const sitemap = readFileSync(sitemapPath, 'utf8');
    expect(sitemap).not.toContain('_sandbox');
  });

  it('shows a fixture with video, a piece without video, and the 4:3 fixture', () => {
    const { root } = readSandbox();
    expect(
      root
        .querySelector('[data-sandbox-gallery="with-video"] [data-piece-slug]')
        ?.getAttribute('data-piece-slug'),
    ).toBe('speckled-latte-mug');
    expect(
      root
        .querySelector('[data-sandbox-gallery="without-video"] [data-piece-slug]')
        ?.getAttribute('data-piece-slug'),
    ).toBe('sage-side-plate');
    expect(
      root
        .querySelector('[data-sandbox-gallery="four-three"] [data-piece-slug]')
        ?.getAttribute('data-piece-slug'),
    ).toBe('umber-coffee-mug');
  });

  it('renders a video control and preload=none video only for the piece with video', () => {
    const { root } = readSandbox();
    const withVideo = root.querySelector('[data-sandbox-gallery="with-video"]');
    const withoutVideo = root.querySelector('[data-sandbox-gallery="without-video"]');

    const video = withVideo?.querySelector('video');
    expect(video).toBeTruthy();
    expect(video?.getAttribute('preload')).toBe('none');
    expect(video?.hasAttribute('controls')).toBe(true);
    expect(video?.getAttribute('poster')).toBeTruthy();
    expect(
      withVideo?.querySelector('[data-gallery-kind="video"][data-gallery-control]'),
    ).toBeTruthy();

    expect(withoutVideo?.querySelector('video')).toBeNull();
    expect(
      withoutVideo?.querySelector('[data-gallery-kind="video"]'),
    ).toBeNull();
    expect(withoutVideo?.innerHTML ?? '').not.toMatch(/Play video/);
  });

  it('uses radio controls and factual alt text from the piece data', () => {
    const { root } = readSandbox();
    const gallery = root.querySelector(
      '[data-sandbox-gallery="with-video"] [data-media-gallery]',
    );
    const radios = gallery?.querySelectorAll('input[type="radio"]') ?? [];
    expect(radios.length).toBe(5);
    expect(radios[0]?.hasAttribute('checked')).toBe(true);

    const mainImage = gallery?.querySelector(
      '[data-gallery-panel="0"] img',
    );
    expect(mainImage?.getAttribute('alt')).toBe('Speckled Latte Mug, front');
    expect(gallery?.querySelector('picture')).toBeNull();
    expect(mainImage?.parentNode?.classList.contains('media-frame')).toBe(true);
  });

  it('keeps the 4:3 fixture in a 3:2 media frame with containment', () => {
    const { html, root } = readSandbox();
    const gallery = root.querySelector(
      '[data-sandbox-gallery="four-three"] [data-media-gallery]',
    );
    const frame = gallery?.querySelector('[data-gallery-panel="0"].media-frame');
    const image = frame?.querySelector('img');

    expect(frame).toBeTruthy();
    expect(image).toBeTruthy();
    expect(image?.parentNode).toBe(frame);
    expect(image?.getAttribute('width')).toBe('1200');
    expect(image?.getAttribute('height')).toBe('900');

    const css = `${collectCss(distDir)}\n${html}`;
    expect(css).toMatch(/--media-aspect:\s*3\s*\/\s*2/);
    expect(css).toMatch(/\.media-frame\{[^}]*aspect-ratio:\s*var\(--media-aspect\)/);
    expect(css).toMatch(/object-fit:\s*contain/);
  });
});
