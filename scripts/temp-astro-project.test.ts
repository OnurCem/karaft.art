import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { lstat, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  CONTACT_EMAIL_PLACEHOLDER,
  HOSTING_PROVIDER_PLACEHOLDER,
  LEGAL_NAME_PLACEHOLDER,
} from '../src/lib/legal';
import type { EtsySnapshot } from '../src/lib/schemas/snapshot';
import {
  astroDataStorePath,
  copyTempAstroProject,
} from './temp-astro-project';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const astroBin = path.join(repoRoot, 'node_modules/.bin/astro');
const checkoutDataStore = astroDataStorePath(repoRoot);
const checkoutAstroCacheDir = path.dirname(checkoutDataStore);
const BUILD_TIMEOUT_MS = 120_000;
const MUG_PAGE = 'pieces/speckled-latte-mug/index.html';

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

async function copyProject(prefix: string): Promise<string> {
  const dir = await makeTempDir(prefix);
  await copyTempAstroProject(repoRoot, dir);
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

async function confirmCareClaimsInTempCopy(projectDir: string): Promise<void> {
  for (const slug of ['speckled-latte-mug', 'pairs-demo-cup'] as const) {
    const overlayPath = path.join(projectDir, 'src/content/pieces', `${slug}.md`);
    const original = await readFile(overlayPath, 'utf8');
    if (original.includes('careConfirmedBy:')) {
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

async function writeCatalogSnapshot(
  projectDir: string,
  emptyCatalog: boolean,
): Promise<string> {
  const snapshot = JSON.parse(
    await readFile(path.join(projectDir, 'data/fixtures/etsy-snapshot.json'), 'utf8'),
  ) as EtsySnapshot;
  if (emptyCatalog) {
    snapshot.listings = [];
    snapshot.retired_listing_ids = [];
  }
  const snapshotPath = path.join(projectDir, 'catalog-snapshot.json');
  await writeFile(snapshotPath, `${JSON.stringify(snapshot, null, 2)}\n`);
  return snapshotPath;
}

function runAstroBuild(
  projectDir: string,
  snapshotPath: string,
): Promise<{ status: number | null; output: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(astroBin, ['build', '--outDir', 'dist'], {
      cwd: projectDir,
      env: {
        ...process.env,
        ASTRO_TELEMETRY_DISABLED: '1',
        KARAFT_PRODUCTION: 'true',
        ETSY_SNAPSHOT: snapshotPath,
      },
    });
    let output = '';
    child.stdout.on('data', (chunk: Buffer | string) => {
      output += chunk.toString();
    });
    child.stderr.on('data', (chunk: Buffer | string) => {
      output += chunk.toString();
    });
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`Astro build timed out in ${projectDir}`));
    }, BUILD_TIMEOUT_MS);
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (status) => {
      clearTimeout(timer);
      resolve({ status, output });
    });
  });
}

describe('temp Astro project copies isolate the content data store', () => {
  it('keeps node_modules caches local to each copy', async () => {
    const first = await copyProject('karaft-cache-a-');
    const second = await copyProject('karaft-cache-b-');

    const firstModules = path.join(first, 'node_modules');
    const secondModules = path.join(second, 'node_modules');
    expect((await lstat(firstModules)).isSymbolicLink()).toBe(false);
    expect((await lstat(secondModules)).isSymbolicLink()).toBe(false);
    expect((await lstat(path.join(firstModules, '.astro'))).isSymbolicLink()).toBe(false);
    expect((await lstat(path.join(secondModules, '.astro'))).isSymbolicLink()).toBe(false);

    const checkoutModules = await realpath(path.join(repoRoot, 'node_modules'));
    expect(await realpath(firstModules)).not.toBe(checkoutModules);
    expect(await realpath(secondModules)).not.toBe(checkoutModules);
    expect(await realpath(path.join(firstModules, '.astro'))).not.toBe(
      await realpath(path.join(secondModules, '.astro')),
    );
  });

  it(
    'lets concurrent production builds keep separate catalogs and data stores',
    async () => {
      const checkoutStoreExisted = existsSync(checkoutDataStore);
      const checkoutStoreBefore = checkoutStoreExisted
        ? readFileSync(checkoutDataStore)
        : null;

      const fullDir = await copyProject('karaft-concurrent-full-');
      const emptyDir = await copyProject('karaft-concurrent-empty-');
      await approveLegalCopy(fullDir);
      await approveLegalCopy(emptyDir);
      await confirmCareClaimsInTempCopy(fullDir);
      await confirmCareClaimsInTempCopy(emptyDir);
      const fullSnapshot = await writeCatalogSnapshot(fullDir, false);
      const emptySnapshot = await writeCatalogSnapshot(emptyDir, true);

      const [fullResult, emptyResult] = await Promise.all([
        runAstroBuild(fullDir, fullSnapshot),
        runAstroBuild(emptyDir, emptySnapshot),
      ]);

      expect(fullResult.status, fullResult.output).toBe(0);
      expect(emptyResult.status, emptyResult.output).toBe(0);
      expect(existsSync(path.join(fullDir, 'dist', MUG_PAGE))).toBe(true);
      expect(existsSync(path.join(emptyDir, 'dist', MUG_PAGE))).toBe(false);

      const fullStore = astroDataStorePath(fullDir);
      const emptyStore = astroDataStorePath(emptyDir);
      expect(existsSync(fullStore)).toBe(true);
      expect(existsSync(emptyStore)).toBe(true);
      expect(await realpath(fullStore)).not.toBe(await realpath(emptyStore));
      expect(await realpath(path.dirname(fullStore))).not.toBe(
        path.resolve(checkoutAstroCacheDir),
      );
      expect(await realpath(path.dirname(emptyStore))).not.toBe(
        path.resolve(checkoutAstroCacheDir),
      );
      if (checkoutStoreExisted) {
        expect(await realpath(fullStore)).not.toBe(await realpath(checkoutDataStore));
        expect(await realpath(emptyStore)).not.toBe(await realpath(checkoutDataStore));
      }

      const fullStoreText = await readFile(fullStore, 'utf8');
      const emptyStoreText = await readFile(emptyStore, 'utf8');
      expect(fullStoreText).toContain('speckled-latte-mug');
      expect(emptyStoreText).not.toContain('speckled-latte-mug');
      expect(fullStoreText).not.toBe(emptyStoreText);

      if (checkoutStoreBefore) {
        expect(readFileSync(checkoutDataStore).equals(checkoutStoreBefore)).toBe(true);
      } else {
        expect(existsSync(checkoutDataStore)).toBe(false);
      }

      const fullPages = readdirSync(path.join(fullDir, 'dist/pieces'));
      expect(fullPages.length).toBeGreaterThan(0);
    },
    BUILD_TIMEOUT_MS * 2,
  );

  it('is used by the three production test files instead of duplicated copy code', () => {
    const productionTests = [
      'scripts/production-build.test.ts',
      'scripts/production-compliance-scan.test.ts',
      'tests/built/structured-data-production.test.ts',
    ];
    for (const relativePath of productionTests) {
      const source = readFileSync(path.join(repoRoot, relativePath), 'utf8');
      expect(source, relativePath).toContain('copyTempAstroProject');
      expect(source, relativePath).not.toContain(
        "cp(path.join(repoRoot, 'src'), path.join(dir, 'src'), { recursive: true })",
      );
      expect(source, relativePath).not.toContain('linkNodeModulesWithIsolatedCaches');
    }
  });
});
