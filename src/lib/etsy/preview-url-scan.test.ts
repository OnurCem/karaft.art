import { spawnSync } from 'node:child_process';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  decodePreviewScanText,
  findPreviewForbiddenEtsyUrls,
  scanPreviewBundleForEtsyUrls,
} from './preview-url-scan';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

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

  it.each([
    ['percent-encoding', 'https://karaftart.etsy%2Ecom/listing/1', 'karaftart.etsy.com'],
    ['named HTML entity', 'https://karaftart.etsy&period;com/listing/1', 'karaftart.etsy.com'],
    ['decimal HTML entity', 'https://karaftart.etsy&#46;com/listing/1', 'karaftart.etsy.com'],
    ['hex HTML entity', 'https://karaftart.etsy&#x2e;com/listing/1', 'karaftart.etsy.com'],
    ['JS hex escape', 'https://karaftart.etsy\\x2ecom/listing/1', 'karaftart.etsy.com'],
    ['JS unicode escape', 'https://karaftart.etsy\\u002ecom/listing/1', 'karaftart.etsy.com'],
    ['JS slash escape', 'https:\\/\\/karaftart.etsy.com/listing/1', 'karaftart.etsy.com'],
  ])('detects an encoded Etsy URL in %s form', (_label, encoded, host) => {
    expect(findPreviewForbiddenEtsyUrls(encoded)).toEqual([host]);
  });

  it('decodes HTML entities, percent-encoding and JS escapes before matching', () => {
    expect(decodePreviewScanText('etsy&#46;com')).toBe('etsy.com');
    expect(decodePreviewScanText('etsy%2Ecom')).toBe('etsy.com');
    expect(decodePreviewScanText('etsy\\u002ecom')).toBe('etsy.com');
    expect(decodePreviewScanText('etsy\\x2ecom')).toBe('etsy.com');
    expect(decodePreviewScanText('https:\\/\\/etsy.com')).toBe('https://etsy.com');
    expect(decodePreviewScanText('etsy&period;com')).toBe('etsy.com');
  });

  it('scans encoded hosts and embedded URLs inside binary files', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'karaft-preview-scan-bin-'));
    await writeFile(path.join(dir, 'index.html'), '<p>etsy&#46;com</p>');
    await writeFile(
      path.join(dir, 'photo.webp'),
      Buffer.from('RIFF....WEBP....https://i.etsystatic.com/x'),
    );
    const hits = scanPreviewBundleForEtsyUrls(dir);
    expect(hits).toEqual([
      { file: 'index.html', match: 'etsy.com' },
      { file: 'photo.webp', match: 'i.etsystatic.com' },
    ]);

    const cli = spawnSync(
      process.execPath,
      [path.join(repoRoot, 'scripts/scan-preview-etsy-urls.mjs'), dir],
      { encoding: 'utf8' },
    );
    expect(cli.status).toBe(1);
    expect(`${cli.stdout}${cli.stderr}`).toContain('etsy.com');
    expect(`${cli.stdout}${cli.stderr}`).toContain('i.etsystatic.com');
  });
});
