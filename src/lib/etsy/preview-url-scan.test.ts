import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  findPreviewForbiddenEtsyUrls,
  scanPreviewBundleForEtsyUrls,
} from './preview-url-scan';

describe('preview Etsy URL scan', () => {
  it('finds etsy.com, etsystatic.com and etsy.me hosts', () => {
    expect(
      findPreviewForbiddenEtsyUrls(
        'Buy at https://karaftart.etsy.com/listing/1/mug and https://i.etsystatic.com/x and https://etsy.me/abc',
      ),
    ).toEqual([
      'karaftart.etsy.com',
      'i.etsystatic.com',
      'etsy.me',
    ]);
  });

  it('ignores the trademark word Etsy when no host is present', () => {
    expect(
      findPreviewForbiddenEtsyUrls(
        "The term 'Etsy' is a trademark of Etsy, Inc. This Application uses Etsy's API, but is not endorsed or certified by Etsy.",
      ),
    ).toEqual([]);
  });

  it('scans HTML, JSON-LD, JS and CSS in a bundle', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'karaft-preview-scan-'));
    await writeFile(path.join(dir, 'index.html'), '<p>Preview: sample data</p>');
    await writeFile(path.join(dir, 'app.js'), 'const shop = "https://karaftart.etsy.com";');
    const hits = scanPreviewBundleForEtsyUrls(dir);
    expect(hits).toEqual([{ file: 'app.js', match: 'karaftart.etsy.com' }]);
  });
});
