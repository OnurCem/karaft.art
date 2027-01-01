import { describe, expect, it } from 'vitest';
import {
  PREVIEW_BANNER_TEXT,
  PREVIEW_BASE_PATH,
  PREVIEW_LEGAL_NOTICE_TEXT,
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
    expect(PREVIEW_LEGAL_NOTICE_TEXT).toBe(
      "About this preview: This preview is hosted on GitHub Pages. It shows synthetic sample data, does not use data retrieved from Etsy's API, and has no links to Etsy or Share & Save. GitHub receives visitors' request data, such as IP addresses, to serve this preview. The draft text below describes the planned karaft.art website and applies to this preview only as corrected by this notice.",
    );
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

  it('corrects preview-inaccurate legal statements without changing source files', () => {
    const terms = rewritePreviewLegalMarkdown(
      'Links from this site to karaftart.etsy.com are Etsy Share & Save links; if you buy after following one, Etsy may refund part of its transaction fees to Karaft Art.\n\nCatalog details such as titles, photos, prices, and availability come from the Karaft Art Etsy shop through Etsy\'s API; check the listing on Etsy for current information before you buy.',
    );
    expect(terms).toContain('This preview has no links to Etsy or Share & Save.');
    expect(terms).toContain(
      'Catalog details such as titles, photos, prices, and availability on this preview are synthetic sample data.',
    );
    expect(terms).not.toContain('Share & Save links');
    expect(terms).not.toContain("Etsy's API");

    const privacy = rewritePreviewLegalHtml(
      '<p>Etsy records visits that arrive through this site&#39;s Share &amp; Save links.</p><p>Hosting provider: [HOSTING PROVIDER PENDING].</p>',
    );
    expect(privacy).toContain('This preview has no Share &amp; Save links.');
    expect(privacy).toContain('Hosting provider for this preview: GitHub Pages.');
    expect(privacy).not.toContain('[HOSTING PROVIDER PENDING]');
  });
});
