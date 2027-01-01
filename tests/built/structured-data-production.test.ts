import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'node-html-parser';
import { afterEach, describe, expect, it } from 'vitest';
import {
  CONTACT_EMAIL_PLACEHOLDER,
  HOSTING_PROVIDER_PLACEHOLDER,
  LEGAL_NAME_PLACEHOLDER,
} from '../../src/lib/legal';
import { linkNodeModulesWithIsolatedCaches } from '../../scripts/temp-astro-project';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const astroBin = path.join(repoRoot, 'node_modules/.bin/astro');
const BUILD_TIMEOUT_MS = 120_000;
const UNVERIFIED_SLUG = 'speckled-latte-mug';
const VERIFIED_SLUG = 'umber-coffee-mug';

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
  );
});

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

async function copyProject(): Promise<string> {
  const dir = await makeTempDir('karaft-jsonld-prod-');
  await Promise.all([
    cp(path.join(repoRoot, 'src'), path.join(dir, 'src'), { recursive: true }),
    cp(path.join(repoRoot, 'data'), path.join(dir, 'data'), { recursive: true }),
    cp(path.join(repoRoot, 'public'), path.join(dir, 'public'), { recursive: true }),
    cp(path.join(repoRoot, 'astro.config.mjs'), path.join(dir, 'astro.config.mjs')),
    cp(path.join(repoRoot, 'tsconfig.json'), path.join(dir, 'tsconfig.json')),
    cp(path.join(repoRoot, 'package.json'), path.join(dir, 'package.json')),
  ]);
  await linkNodeModulesWithIsolatedCaches(repoRoot, dir);
  return dir;
}

async function approveLegalCopy(projectDir: string): Promise<void> {
  for (const slug of ['terms', 'privacy'] as const) {
    const filePath = path.join(projectDir, 'src/content/legal', `${slug}.md`);
    const original = await readFile(filePath, 'utf8');
    const approved = original
      .replace('approval: pending', 'approval: approved')
      .replaceAll(CONTACT_EMAIL_PLACEHOLDER, 'production-fixture@karaft.invalid')
      .replaceAll(LEGAL_NAME_PLACEHOLDER, 'Karaft Art')
      .replaceAll(HOSTING_PROVIDER_PLACEHOLDER, 'Example Hosting');
    await writeFile(filePath, approved);
  }
}

async function removeOverlayShareSaveUrl(
  projectDir: string,
  slug: string,
): Promise<void> {
  const filePath = path.join(projectDir, 'src/content/pieces', `${slug}.md`);
  const original = await readFile(filePath, 'utf8');
  const updated = original.replace(/^etsyShareSaveUrl:.*\n/m, '');
  if (updated === original) {
    throw new Error(`Overlay ${slug} is missing etsyShareSaveUrl.`);
  }
  await writeFile(filePath, updated);
}

async function writeTempCatalogSnapshot(projectDir: string): Promise<string> {
  const snapshotPath = path.join(projectDir, 'catalog-snapshot.json');
  await writeFile(
    snapshotPath,
    await readFile(path.join(projectDir, 'data/fixtures/etsy-snapshot.json')),
  );
  return snapshotPath;
}

async function confirmCareClaimsInTempCopy(projectDir: string): Promise<void> {
  const piecesDir = path.join(projectDir, 'src/content/pieces');
  for (const name of readdirSync(piecesDir).filter((entry) => entry.endsWith('.md'))) {
    const overlayPath = path.join(piecesDir, name);
    const original = await readFile(overlayPath, 'utf8');
    if (
      original.includes('careConfirmedBy:') ||
      (!/careVerified:\s*true/.test(original) &&
        !/foodSafe:\s*true/.test(original) &&
        !/leadFree:\s*true/.test(original) &&
        !/microwaveSafe:\s*true/.test(original) &&
        !/dishwasherSafe:\s*true/.test(original))
    ) {
      continue;
    }
    await writeFile(
      overlayPath,
      original.replace(
        /careVerified: (true|false)\n/,
        'careVerified: $1\ncareConfirmedBy: owner\ncareConfirmedAt: "2026-12-30"\n',
      ),
    );
  }
}

function runProductionBuild(
  projectDir: string,
  snapshotPath: string,
): {
  status: number | null;
  output: string;
} {
  const result = spawnSync(astroBin, ['build'], {
    cwd: projectDir,
    encoding: 'utf8',
    timeout: BUILD_TIMEOUT_MS,
    env: {
      ...process.env,
      ASTRO_TELEMETRY_DISABLED: '1',
      KARAFT_PRODUCTION: 'true',
      ETSY_SNAPSHOT: snapshotPath,
    },
  });

  return {
    status: result.status,
    output: `${result.stdout ?? ''}${result.stderr ?? ''}`,
  };
}

function productJsonLd(htmlPath: string): {
  offers?: { url?: string };
} {
  const html = readFileSync(htmlPath, 'utf8');
  const root = parse(html);
  const scripts = root.querySelectorAll('script[type="application/ld+json"]');
  const products = scripts
    .map((script) => JSON.parse(script.innerHTML) as { '@type'?: string; offers?: { url?: string } })
    .filter((node) => node['@type'] === 'Product');
  expect(products).toHaveLength(1);
  return products[0] ?? {};
}

describe('production structured data', () => {
  it(
    'omits Offer in a production build when a piece has no verified Share & Save link',
    async () => {
      const projectDir = await copyProject();
      await approveLegalCopy(projectDir);
      await confirmCareClaimsInTempCopy(projectDir);
      await removeOverlayShareSaveUrl(projectDir, UNVERIFIED_SLUG);
      const snapshotPath = await writeTempCatalogSnapshot(projectDir);

      const result = runProductionBuild(projectDir, snapshotPath);
      expect(result.status, result.output).toBe(0);

      const unverifiedPath = path.join(
        projectDir,
        'dist/pieces',
        UNVERIFIED_SLUG,
        'index.html',
      );
      const verifiedPath = path.join(
        projectDir,
        'dist/pieces',
        VERIFIED_SLUG,
        'index.html',
      );
      expect(existsSync(unverifiedPath)).toBe(true);
      expect(existsSync(verifiedPath)).toBe(true);

      const unverified = productJsonLd(unverifiedPath);
      expect(unverified.offers).toBeUndefined();
      expect(JSON.stringify(unverified)).not.toContain('"Offer"');

      const verified = productJsonLd(verifiedPath);
      expect(verified.offers?.url).toBe(
        'https://karaftart.etsy.com/listing/9000000002/umber-coffee-mug',
      );
    },
    BUILD_TIMEOUT_MS,
  );
});
