import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'node-html-parser';
import { afterEach, describe, expect, it } from 'vitest';
import { scanPreviewBundleForEtsyUrls } from '../src/lib/etsy/preview-url-scan';
import {
  PREVIEW_BANNER_TEXT,
  PREVIEW_LEGAL_NOTICE_TEXT,
  PREVIEW_ROBOTS_META,
} from '../src/lib/preview';
import { ETSY_TRADEMARK_NOTICE } from '../src/lib/site';
import { copyTempAstroProject } from './temp-astro-project';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const astroBin = path.join(repoRoot, 'node_modules/.bin/astro');
const BUILD_TIMEOUT_MS = 120_000;
const REQUIRED_PAGES = [
  'index.html',
  'mugs/index.html',
  'cups/index.html',
  'plates/index.html',
  'studio-and-care/index.html',
  'pieces/speckled-latte-mug/index.html',
  'terms/index.html',
  'privacy/index.html',
  '404.html',
] as const;

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
  );
});

function collectHtmlFiles(directory: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const filePath = path.join(directory, entry.name);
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

function runPreviewBuild(projectDir: string): {
  status: number | null;
  output: string;
  outDir: string;
} {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    ASTRO_TELEMETRY_DISABLED: '1',
    KARAFT_PREVIEW: 'true',
    ETSY_SNAPSHOT: 'fixtures',
  };
  delete env.KARAFT_PRODUCTION;
  delete env.PROD;

  const result = spawnSync(astroBin, ['build', '--outDir', 'dist'], {
    cwd: projectDir,
    encoding: 'utf8',
    timeout: BUILD_TIMEOUT_MS,
    env,
  });
  const outDir = path.join(projectDir, 'dist');
  if (result.status === 0) {
    const finalize = spawnSync(
      process.execPath,
      [path.join(repoRoot, 'scripts/finalize-preview-build.mjs'), outDir],
      { encoding: 'utf8' },
    );
    const scan = spawnSync(
      process.execPath,
      [path.join(repoRoot, 'scripts/scan-preview-etsy-urls.mjs'), outDir],
      { encoding: 'utf8' },
    );
    return {
      status: finalize.status === 0 && scan.status === 0 ? 0 : 1,
      output: `${result.stdout ?? ''}${result.stderr ?? ''}${finalize.stdout ?? ''}${finalize.stderr ?? ''}${scan.stdout ?? ''}${scan.stderr ?? ''}`,
      outDir,
    };
  }
  return {
    status: result.status,
    output: `${result.stdout ?? ''}${result.stderr ?? ''}`,
    outDir,
  };
}

describe('preview sample-data build', () => {
  it(
    'builds a GitHub Pages preview with banner, noindex, inert Etsy controls, and no Etsy URLs',
    async () => {
      const projectDir = await mkdtemp(path.join(tmpdir(), 'karaft-preview-build-'));
      tempDirs.push(projectDir);
      await copyTempAstroProject(repoRoot, projectDir);

      const result = runPreviewBuild(projectDir);
      expect(result.status, result.output).toBe(0);

      for (const page of REQUIRED_PAGES) {
        expect(existsSync(path.join(result.outDir, page)), page).toBe(true);
      }

      expect(existsSync(path.join(result.outDir, 'sitemap-index.xml'))).toBe(false);
      expect(existsSync(path.join(result.outDir, 'sitemap-0.xml'))).toBe(false);
      expect(existsSync(path.join(result.outDir, '_sandbox'))).toBe(false);
      expect(existsSync(path.join(result.outDir, '.nojekyll'))).toBe(true);

      const robots = readFileSync(path.join(result.outDir, 'robots.txt'), 'utf8');
      expect(robots).toContain('User-agent: *');
      expect(robots).toContain('Allow: /');
      expect(robots).not.toContain('Sitemap:');
      expect(robots).not.toMatch(/Disallow:/i);

      const htmlFiles = collectHtmlFiles(result.outDir);
      expect(htmlFiles.length).toBeGreaterThan(0);

      for (const pageFile of htmlFiles) {
        const html = readFileSync(pageFile, 'utf8');
        const root = parse(html);
        const page = path.relative(result.outDir, pageFile);

        expect(html, page).toContain(PREVIEW_BANNER_TEXT);
        expect(
          root.querySelector('[data-preview-banner]')?.text.trim(),
          page,
        ).toBe(PREVIEW_BANNER_TEXT);
        expect(
          root.querySelector('meta[name="robots"]')?.getAttribute('content'),
          page,
        ).toBe(PREVIEW_ROBOTS_META);
        expect(
          root.querySelector('[data-etsy-trademark-notice]')?.text.trim(),
          page,
        ).toBe(ETSY_TRADEMARK_NOTICE);

        const assetHrefs = [
          ...root.querySelectorAll('link[rel="icon"]'),
          ...root.querySelectorAll('link[rel="apple-touch-icon"]'),
          ...root.querySelectorAll('link[rel="manifest"]'),
        ].map((node) => node.getAttribute('href') ?? '');
        expect(assetHrefs.length, page).toBeGreaterThan(0);
        for (const href of assetHrefs) {
          expect(href.startsWith('/karaft.art/'), `${page} ${href}`).toBe(true);
        }

        for (const link of root.querySelectorAll('a[href]')) {
          const href = link.getAttribute('href') ?? '';
          expect(href, page).not.toMatch(/etsy\.com|etsystatic\.com|etsy\.me/i);
          if (href.startsWith('/')) {
            expect(href.startsWith('/karaft.art/'), `${page} ${href}`).toBe(true);
          }
        }
      }

      const home = parse(readFileSync(path.join(result.outDir, 'index.html'), 'utf8'));
      expect(home.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
        'https://onurcem.github.io/karaft.art/',
      );
      const organization = home
        .querySelectorAll('script[type="application/ld+json"]')
        .map((node) => JSON.parse(node.text) as { '@type'?: string; sameAs?: unknown });
      const org = organization.find((entry) => entry['@type'] === 'Organization');
      expect(org).toBeTruthy();
      expect(org).not.toHaveProperty('sameAs');

      const productHtml = readFileSync(
        path.join(result.outDir, 'pieces/speckled-latte-mug/index.html'),
        'utf8',
      );
      const product = parse(productHtml);
      const buy = product.querySelector('[data-product-cta] button');
      expect(buy?.text.trim()).toContain('Buy on Etsy');
      expect(buy?.hasAttribute('disabled')).toBe(true);
      expect(product.querySelector('[data-product-cta] a')).toBeNull();

      const productLd = product
        .querySelectorAll('script[type="application/ld+json"]')
        .map((node) => JSON.parse(node.text) as { '@type'?: string; offers?: unknown; url?: unknown });
      const productEntry = productLd.find((entry) => entry['@type'] === 'Product');
      expect(productEntry).toBeTruthy();
      expect(productEntry).not.toHaveProperty('offers');
      expect(productEntry).not.toHaveProperty('url');

      const terms = parse(readFileSync(path.join(result.outDir, 'terms/index.html'), 'utf8'));
      expect(terms.querySelector('[data-legal-draft-notice]')?.text.trim()).toBe(
        'Draft — pending approval',
      );
      expect(
        terms.querySelector('[data-preview-legal-notice]')?.text.replace(/\s+/g, ' ').trim(),
      ).toBe(PREVIEW_LEGAL_NOTICE_TEXT);
      const privacyPage = parse(
        readFileSync(path.join(result.outDir, 'privacy/index.html'), 'utf8'),
      );
      expect(
        privacyPage.querySelector('[data-preview-legal-notice]')?.text.replace(/\s+/g, ' ').trim(),
      ).toBe(PREVIEW_LEGAL_NOTICE_TEXT);
      const termsProse = terms.querySelector('.legal-prose')?.text ?? '';
      expect(termsProse).toContain('in the Karaft Art Etsy shop');
      expect(termsProse).not.toContain('in the Karaft Art shop at the Karaft Art Etsy shop');
      expect(termsProse).toContain('This preview has no links to Etsy or Share & Save.');
      expect(termsProse).toContain(
        'Catalog details such as titles, photos, prices, and availability on this preview are synthetic sample data.',
      );
      expect(termsProse).not.toContain('Share & Save links');
      expect(termsProse).not.toContain("through Etsy's API");

      const privacy = parse(
        readFileSync(path.join(result.outDir, 'privacy/index.html'), 'utf8'),
      );
      const privacyProse = privacy.querySelector('.legal-prose')?.text ?? '';
      expect(privacyProse).toContain('This preview has no Share & Save links.');
      expect(privacyProse).toContain('Hosting provider for this preview: GitHub Pages.');
      expect(privacyProse).not.toContain('[HOSTING PROVIDER PENDING]');

      const manifest = JSON.parse(
        readFileSync(path.join(result.outDir, 'site.webmanifest'), 'utf8'),
      ) as { start_url: string; icons: { src: string }[] };
      expect(manifest.start_url).toBe('/karaft.art/');
      for (const icon of manifest.icons) {
        expect(icon.src.startsWith('/karaft.art/')).toBe(true);
      }

      expect(scanPreviewBundleForEtsyUrls(result.outDir)).toEqual([]);
    },
    BUILD_TIMEOUT_MS,
  );

  it(
    'refuses to combine preview mode with a production flag',
    async () => {
      const projectDir = await mkdtemp(path.join(tmpdir(), 'karaft-preview-conflict-'));
      tempDirs.push(projectDir);
      await copyTempAstroProject(repoRoot, projectDir);
      const result = spawnSync(astroBin, ['build', '--outDir', 'dist'], {
        cwd: projectDir,
        encoding: 'utf8',
        timeout: BUILD_TIMEOUT_MS,
        env: {
          ...process.env,
          ASTRO_TELEMETRY_DISABLED: '1',
          KARAFT_PREVIEW: 'true',
          KARAFT_PRODUCTION: 'true',
        },
      });
      expect(result.status).not.toBe(0);
      expect(`${result.stdout ?? ''}${result.stderr ?? ''}`).toMatch(
        /Preview builds cannot run with KARAFT_PRODUCTION/,
      );
    },
    BUILD_TIMEOUT_MS,
  );
});
