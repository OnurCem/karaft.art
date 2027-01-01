import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'node-html-parser';
import { describe, expect, it } from 'vitest';
import {
  PREVIEW_BANNER_TEXT,
  PREVIEW_LEGAL_NOTICE_TEXT,
  PREVIEW_ROBOTS_META,
} from '../../src/lib/preview';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../..');
const distDir = join(repoRoot, 'dist');

function collectHtmlFiles(directory: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const filePath = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectHtmlFiles(filePath));
      continue;
    }
    if (entry.name.endsWith('.html')) {
      files.push(filePath);
    }
  }
  return files.sort();
}

describe('default build stays out of preview mode', () => {
  it('does not emit the preview banner or preview robots directive', () => {
    const pages = collectHtmlFiles(distDir);
    expect(pages.length).toBeGreaterThan(0);

    for (const pageFile of pages) {
      const html = readFileSync(pageFile, 'utf8');
      const root = parse(html);
      expect(html).not.toContain(PREVIEW_BANNER_TEXT);
      expect(html).not.toContain('site-header__shop--inert');
      expect(html).not.toContain('site-footer__shop');
      expect(html).not.toContain('preview-banner');
      expect(root.querySelector('[data-preview-banner]')).toBeNull();
      expect(root.querySelector('[data-preview-inert]')).toBeNull();
      expect(root.querySelector('meta[name="robots"]')?.getAttribute('content')).not.toBe(
        PREVIEW_ROBOTS_META,
      );
    }

    const home = parse(readFileSync(join(distDir, 'index.html'), 'utf8'));
    expect(home.querySelector('meta[name="robots"]')).toBeNull();
    expect(home.querySelector('a[href="https://karaftart.etsy.com"]')).toBeTruthy();

    for (const slug of ['terms', 'privacy'] as const) {
      const legal = parse(readFileSync(join(distDir, `${slug}/index.html`), 'utf8'));
      expect(legal.querySelector('[data-preview-legal-notice]')).toBeNull();
      expect(legal.text).not.toContain(PREVIEW_LEGAL_NOTICE_TEXT);
    }

    const privacy = parse(readFileSync(join(distDir, 'privacy/index.html'), 'utf8'));
    expect(privacy.querySelector('.legal-prose')?.text).toContain(
      '[HOSTING PROVIDER PENDING]',
    );
  });
});
