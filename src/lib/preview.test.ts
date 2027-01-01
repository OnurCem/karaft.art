import { describe, expect, it } from 'vitest';
import {
  PREVIEW_BANNER_TEXT,
  PREVIEW_BASE_PATH,
  PREVIEW_ROBOTS_META,
  PREVIEW_ROBOTS_TXT,
  PREVIEW_SITE_URL,
  assertKaraftPreviewBuildMode,
  isKaraftPreviewBuild,
  previewProductionConflictError,
  rewritePreviewLegalHtml,
  rewritePreviewLegalMarkdown,
  stripBase,
  withBase,
} from './preview';

describe('preview build flag', () => {
  it('is off unless KARAFT_PREVIEW is true or 1', () => {
    expect(isKaraftPreviewBuild({})).toBe(false);
    expect(isKaraftPreviewBuild({ KARAFT_PREVIEW: 'false' })).toBe(false);
    expect(isKaraftPreviewBuild({ NODE_ENV: 'production' })).toBe(false);
    expect(isKaraftPreviewBuild({ KARAFT_PRODUCTION: 'true' })).toBe(false);
    expect(isKaraftPreviewBuild({ KARAFT_PREVIEW: 'true' })).toBe(true);
    expect(isKaraftPreviewBuild({ KARAFT_PREVIEW: '1' })).toBe(true);
  });

  it('rejects combining preview and production flags', () => {
    expect(() =>
      assertKaraftPreviewBuildMode({
        KARAFT_PREVIEW: 'true',
        KARAFT_PRODUCTION: 'true',
      }),
    ).toThrow(previewProductionConflictError());
    expect(() =>
      assertKaraftPreviewBuildMode({ KARAFT_PREVIEW: 'true' }),
    ).not.toThrow();
  });
});

describe('preview base path', () => {
  it('leaves production paths unchanged', () => {
    expect(withBase('/mugs/', {})).toBe('/mugs/');
    expect(withBase('/', {})).toBe('/');
    expect(stripBase('/mugs/', {})).toBe('/mugs/');
  });

  it('prefixes GitHub Pages project paths in preview mode', () => {
    const env = { KARAFT_PREVIEW: 'true' };
    expect(withBase('/', env)).toBe('/karaft.art/');
    expect(withBase('/mugs/', env)).toBe('/karaft.art/mugs/');
    expect(withBase('/karaft.art/mugs/', env)).toBe('/karaft.art/mugs/');
    expect(withBase('https://www.instagram.com/karaftart/', env)).toBe(
      'https://www.instagram.com/karaftart/',
    );
    expect(stripBase('/karaft.art/', env)).toBe('/');
    expect(stripBase('/karaft.art/terms/', env)).toBe('/terms/');
    expect(PREVIEW_BASE_PATH).toBe('/karaft.art');
    expect(PREVIEW_SITE_URL).toBe('https://onurcem.github.io/karaft.art/');
  });
});

describe('preview copy', () => {
  it('keeps the required banner, robots meta, and crawlable robots.txt', () => {
    expect(PREVIEW_BANNER_TEXT).toBe('Preview: sample data');
    expect(PREVIEW_ROBOTS_META).toBe('noindex, nofollow');
    expect(PREVIEW_ROBOTS_TXT).toContain('Allow: /');
    expect(PREVIEW_ROBOTS_TXT).not.toContain('Sitemap:');
    expect(PREVIEW_ROBOTS_TXT).not.toMatch(/Disallow:/i);
  });

  it('turns legal Etsy links and hosts into inert shop labels', () => {
    const markdown =
      'Shop at [https://karaftart.etsy.com](https://karaftart.etsy.com) or karaftart.etsy.com.';
    const rewritten = rewritePreviewLegalMarkdown(markdown);
    expect(rewritten).not.toMatch(/etsy\.com/i);
    expect(rewritten).toContain('the Karaft Art Etsy shop');

    const html =
      '<p>Visit <a href="https://karaftart.etsy.com">https://karaftart.etsy.com</a>.</p>';
    expect(rewritePreviewLegalHtml(html)).not.toMatch(/etsy\.com/i);
  });
});
