import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  INTERNAL_OUTPUT_DIRS,
  INTERNAL_PAGE_ROUTES,
  INTERNAL_SITEMAP_MARKERS,
} from '../src/lib/internal-pages';
import {
  CONTACT_EMAIL_PLACEHOLDER,
  HOSTING_PROVIDER_PLACEHOLDER,
  LEGAL_NAME_PLACEHOLDER,
} from '../src/lib/legal';
import type { EtsySnapshot } from '../src/lib/schemas/snapshot';
import { APPROVED_CONTACT_EMAIL } from '../src/lib/site';
import { linkNodeModulesWithIsolatedCaches } from './temp-astro-project';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fixtureSnapshotPath = path.join(repoRoot, 'data/fixtures/etsy-snapshot.json');
const astroBin = path.join(repoRoot, 'node_modules/.bin/astro');

const PUBLIC_OUTPUTS = [
  'index.html',
  'mugs/index.html',
  'cups/index.html',
  'plates/index.html',
  'studio-and-care/index.html',
  'terms/index.html',
  'privacy/index.html',
  '404.html',
] as const;

const BUILD_TIMEOUT_MS = 120_000;
/**
 * Reserved .invalid fixture address. It can never become the approved
 * contact, so production-build copies stay independent of mailto allowlisting.
 */
const PRODUCTION_LEGAL_FIXTURE_EMAIL = 'production-fixture@karaft.invalid';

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

/**
 * Isolated project copy so production catalog builds can approve legal files
 * without changing the working tree. The legal gate itself stays in force:
 * `build:production` still fails while the committed copy is pending.
 */
async function copyProject(): Promise<string> {
  const dir = await makeTempDir('karaft-prod-build-');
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

/**
 * Same production-ready legal copy the unit legal-gate tests describe:
 * `approval: approved` and no bracketed PENDING placeholders.
 */
async function approveLegalCopy(projectDir: string): Promise<void> {
  for (const slug of ['terms', 'privacy'] as const) {
    const filePath = path.join(projectDir, 'src/content/legal', `${slug}.md`);
    const original = await readFile(filePath, 'utf8');
    const approved = original
      .replace('approval: pending', 'approval: approved')
      .replaceAll(CONTACT_EMAIL_PLACEHOLDER, PRODUCTION_LEGAL_FIXTURE_EMAIL)
      .replaceAll(LEGAL_NAME_PLACEHOLDER, 'Karaft Art')
      .replaceAll(HOSTING_PROVIDER_PLACEHOLDER, 'Example Hosting');
    await writeFile(filePath, approved);
  }
}

function loadFixtureSnapshot(): EtsySnapshot {
  return JSON.parse(readFileSync(fixtureSnapshotPath, 'utf8')) as EtsySnapshot;
}

async function writeSnapshot(
  projectDir: string,
  snapshot: EtsySnapshot,
): Promise<string> {
  const snapshotPath = path.join(projectDir, 'catalog-snapshot.json');
  await writeFile(snapshotPath, `${JSON.stringify(snapshot, null, 2)}\n`);
  return snapshotPath;
}

function overlayListingIds(projectDir: string): string[] {
  const piecesDir = path.join(projectDir, 'src/content/pieces');
  return readdirSync(piecesDir)
    .filter((name) => name.endsWith('.md'))
    .map((name) => {
      const raw = readFileSync(path.join(piecesDir, name), 'utf8');
      const match = /etsyListingId:\s*"(\d+)"/.exec(raw);
      if (!match?.[1]) {
        throw new Error(`Overlay ${name} is missing etsyListingId.`);
      }
      return match[1];
    });
}

function runAstroBuild(
  projectDir: string,
  env: NodeJS.ProcessEnv,
  outDirName = 'dist',
): { status: number | null; output: string; outDir: string } {
  const childEnv: NodeJS.ProcessEnv = {
    ...process.env,
    ASTRO_TELEMETRY_DISABLED: '1',
    XDG_CACHE_HOME: path.join(projectDir, '.cache'),
    ...env,
  };
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) {
      delete childEnv[key];
    }
  }

  const result = spawnSync(astroBin, ['build', '--outDir', outDirName], {
    cwd: projectDir,
    encoding: 'utf8',
    timeout: BUILD_TIMEOUT_MS,
    env: childEnv,
  });

  return {
    status: result.status,
    output: `${result.stdout ?? ''}${result.stderr ?? ''}`,
    outDir: path.join(projectDir, outDirName),
  };
}

async function writeFixtureCatalogSnapshot(projectDir: string): Promise<string> {
  return writeSnapshot(projectDir, loadFixtureSnapshot());
}

async function clearCareClaimsInTempCopy(projectDir: string): Promise<void> {
  const piecesDir = path.join(projectDir, 'src/content/pieces');
  for (const name of readdirSync(piecesDir).filter((entry) => entry.endsWith('.md'))) {
    const overlayPath = path.join(piecesDir, name);
    const original = await readFile(overlayPath, 'utf8');
    const cleared = original
      .replace(/careVerified:\s*(true|false)/, 'careVerified: false')
      .replace(/foodSafe:\s*(true|false)/, 'foodSafe: false')
      .replace(/leadFree:\s*(true|false)/, 'leadFree: false')
      .replace(/microwaveSafe:\s*(true|false)/, 'microwaveSafe: false')
      .replace(/dishwasherSafe:\s*(true|false)/, 'dishwasherSafe: false')
      .replace(/careConfirmedBy:.*\n/, '')
      .replace(/careConfirmedAt:.*\n/, '');
    await writeFile(overlayPath, cleared);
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

function sitemapText(outDir: string): string {
  const files = ['sitemap-index.xml', 'sitemap-0.xml']
    .map((name) => path.join(outDir, name))
    .filter((filePath) => existsSync(filePath));
  expect(files.length, 'sitemap files are missing from the build output').toBeGreaterThan(
    0,
  );
  return files.map((filePath) => readFileSync(filePath, 'utf8')).join('\n');
}

function assertPublicPages(outDir: string): void {
  for (const relativePath of PUBLIC_OUTPUTS) {
    expect(
      existsSync(path.join(outDir, relativePath)),
      `${relativePath} is missing from the production build`,
    ).toBe(true);
  }
}

function assertNoInternalOutput(outDir: string): void {
  for (const directory of INTERNAL_OUTPUT_DIRS) {
    expect(
      existsSync(path.join(outDir, directory)),
      `${directory}/ should not be emitted in a production build`,
    ).toBe(false);
  }

  for (const route of INTERNAL_PAGE_ROUTES) {
    expect(
      existsSync(path.join(outDir, route.output)),
      `${route.output} should not be emitted in a production build`,
    ).toBe(false);
  }

  const sitemap = sitemapText(outDir);
  for (const marker of INTERNAL_SITEMAP_MARKERS) {
    expect(sitemap).not.toContain(marker);
  }
}

function assertInternalOutput(outDir: string): void {
  for (const route of INTERNAL_PAGE_ROUTES) {
    const htmlPath = path.join(outDir, route.output);
    expect(existsSync(htmlPath), `${route.output} is missing from the preview build`).toBe(
      true,
    );
    const html = readFileSync(htmlPath, 'utf8');
    expect(html).toContain('name="robots"');
    expect(html).toContain('noindex');
  }

  const sitemap = sitemapText(outDir);
  for (const marker of INTERNAL_SITEMAP_MARKERS) {
    expect(sitemap).not.toContain(marker);
  }
}

describe('production builds exclude internal pages', () => {
  it('uses a reserved legal fixture address that cannot become the approved contact', () => {
    expect(PRODUCTION_LEGAL_FIXTURE_EMAIL.endsWith('.invalid')).toBe(true);
    expect(APPROVED_CONTACT_EMAIL).not.toBe(PRODUCTION_LEGAL_FIXTURE_EMAIL);
  });

  it(
    'still fails while the legal copy is pending',
    async () => {
      const projectDir = await copyProject();
      await clearCareClaimsInTempCopy(projectDir);
      const snapshotPath = await writeFixtureCatalogSnapshot(projectDir);
      const result = runAstroBuild(projectDir, {
        KARAFT_PRODUCTION: 'true',
        ETSY_SNAPSHOT: snapshotPath,
      });

      expect(result.status).not.toBe(0);
      expect(result.output).toMatch(/not approved for production/);
    },
    BUILD_TIMEOUT_MS,
  );

  it(
    'builds the normal fixtures without internal pages',
    async () => {
      const projectDir = await copyProject();
      await approveLegalCopy(projectDir);
      await confirmCareClaimsInTempCopy(projectDir);
      const snapshotPath = await writeFixtureCatalogSnapshot(projectDir);
      const result = runAstroBuild(projectDir, {
        KARAFT_PRODUCTION: 'true',
        ETSY_SNAPSHOT: snapshotPath,
      });

      expect(result.status, result.output).toBe(0);
      const outDir = result.outDir;
      assertPublicPages(outDir);
      expect(existsSync(path.join(outDir, 'pieces/speckled-latte-mug/index.html'))).toBe(
        true,
      );
      assertNoInternalOutput(outDir);
    },
    BUILD_TIMEOUT_MS,
  );

  it(
    'builds an empty catalog without internal pages',
    async () => {
      const projectDir = await copyProject();
      await approveLegalCopy(projectDir);
      await clearCareClaimsInTempCopy(projectDir);
      const snapshot = loadFixtureSnapshot();
      snapshot.listings = [];
      snapshot.retired_listing_ids = [];
      const snapshotPath = await writeSnapshot(projectDir, snapshot);
      const result = runAstroBuild(projectDir, {
        KARAFT_PRODUCTION: 'true',
        ETSY_SNAPSHOT: snapshotPath,
      });

      expect(result.status, result.output).toBe(0);
      const outDir = result.outDir;
      assertPublicPages(outDir);
      expect(existsSync(path.join(outDir, 'pieces/speckled-latte-mug/index.html'))).toBe(
        false,
      );
      assertNoInternalOutput(outDir);
    },
    BUILD_TIMEOUT_MS,
  );

  it(
    'builds when every piece is private without internal pages',
    async () => {
      const projectDir = await copyProject();
      await approveLegalCopy(projectDir);
      await clearCareClaimsInTempCopy(projectDir);
      const snapshot = loadFixtureSnapshot();
      snapshot.listings = snapshot.listings.map((listing) => ({
        ...listing,
        is_private: true,
      }));
      const snapshotPath = await writeSnapshot(projectDir, snapshot);
      const result = runAstroBuild(projectDir, {
        KARAFT_PRODUCTION: 'true',
        ETSY_SNAPSHOT: snapshotPath,
      });

      expect(result.status, result.output).toBe(0);
      const outDir = result.outDir;
      assertPublicPages(outDir);
      expect(existsSync(path.join(outDir, 'pieces/speckled-latte-mug/index.html'))).toBe(
        false,
      );
      assertNoInternalOutput(outDir);
    },
    BUILD_TIMEOUT_MS,
  );

  it(
    'builds when every piece is retired without internal pages',
    async () => {
      const projectDir = await copyProject();
      await approveLegalCopy(projectDir);
      await clearCareClaimsInTempCopy(projectDir);
      const snapshot = loadFixtureSnapshot();
      snapshot.listings = [];
      snapshot.retired_listing_ids = overlayListingIds(projectDir);
      const snapshotPath = await writeSnapshot(projectDir, snapshot);
      const result = runAstroBuild(projectDir, {
        KARAFT_PRODUCTION: 'true',
        ETSY_SNAPSHOT: snapshotPath,
      });

      expect(result.status, result.output).toBe(0);
      const outDir = result.outDir;
      assertPublicPages(outDir);
      expect(existsSync(path.join(outDir, 'pieces/speckled-latte-mug/index.html'))).toBe(
        false,
      );
      assertNoInternalOutput(outDir);
    },
    BUILD_TIMEOUT_MS,
  );

  it(
    'keeps internal pages with noindex in a non-production build',
    async () => {
      const projectDir = await copyProject();
      const result = runAstroBuild(projectDir, {
        KARAFT_PRODUCTION: undefined,
        PROD: undefined,
      });

      expect(result.status, result.output).toBe(0);
      const outDir = result.outDir;
      assertPublicPages(outDir);
      assertInternalOutput(outDir);
    },
    BUILD_TIMEOUT_MS,
  );

  it(
    'fails a production build that uses the fixture snapshot',
    async () => {
      const projectDir = await copyProject();
      await approveLegalCopy(projectDir);
      const result = runAstroBuild(projectDir, {
        KARAFT_PRODUCTION: 'true',
        ETSY_SNAPSHOT: 'fixtures',
      });

      expect(result.status).not.toBe(0);
      expect(result.output).toMatch(/cannot use the fixture snapshot/);
      expect(
        existsSync(path.join(result.outDir, 'pieces/speckled-latte-mug/index.html')),
      ).toBe(false);
    },
    BUILD_TIMEOUT_MS,
  );

  it(
    'fails a production build when a piece sets care claims without owner confirmation',
    async () => {
      const projectDir = await copyProject();
      await approveLegalCopy(projectDir);
      const snapshotPath = await writeFixtureCatalogSnapshot(projectDir);
      const result = runAstroBuild(projectDir, {
        KARAFT_PRODUCTION: 'true',
        ETSY_SNAPSHOT: snapshotPath,
      });

      expect(result.status).not.toBe(0);
      expect(result.output).toMatch(/speckled-latte-mug|pairs-demo-cup/);
      expect(result.output).toMatch(/careConfirmedBy: owner/);
      expect(
        existsSync(path.join(result.outDir, 'pieces/speckled-latte-mug/index.html')),
      ).toBe(false);
    },
    BUILD_TIMEOUT_MS,
  );

  it(
    'never renders speckled mug care claims in a production build of committed overlays',
    async () => {
      const projectDir = await copyProject();
      await approveLegalCopy(projectDir);
      const snapshotPath = await writeFixtureCatalogSnapshot(projectDir);
      const result = runAstroBuild(projectDir, {
        KARAFT_PRODUCTION: 'true',
        ETSY_SNAPSHOT: snapshotPath,
      });

      expect(result.status).not.toBe(0);
      const mugPage = path.join(
        result.outDir,
        'pieces/speckled-latte-mug/index.html',
      );
      if (existsSync(mugPage)) {
        const html = readFileSync(mugPage, 'utf8');
        expect(html).not.toMatch(/Food safe|Lead-free|Microwave safe|Dishwasher/i);
      }
    },
    BUILD_TIMEOUT_MS,
  );

  it(
    'allows a non-production build when fixture care claims have no confirmation',
    async () => {
      const projectDir = await copyProject();
      const result = runAstroBuild(projectDir, {
        KARAFT_PRODUCTION: undefined,
        PROD: undefined,
      });

      expect(result.status, result.output).toBe(0);
    },
    BUILD_TIMEOUT_MS,
  );

  it(
    'fails production and fixture builds when an overlay buy URL names a different listing',
    async () => {
      const projectDir = await copyProject();
      await approveLegalCopy(projectDir);
      await confirmCareClaimsInTempCopy(projectDir);
      const overlayPath = path.join(
        projectDir,
        'src/content/pieces/speckled-latte-mug.md',
      );
      const original = await readFile(overlayPath, 'utf8');
      await writeFile(
        overlayPath,
        original.replace(
          'https://karaftart.etsy.com/listing/9000000001/speckled-latte-mug',
          'https://karaftart.etsy.com/listing/9000000002/umber-coffee-mug',
        ),
      );
      const snapshotPath = await writeFixtureCatalogSnapshot(projectDir);

      const production = runAstroBuild(projectDir, {
        KARAFT_PRODUCTION: 'true',
        ETSY_SNAPSHOT: snapshotPath,
      });
      expect(production.status).not.toBe(0);
      expect(production.output).toMatch(/speckled-latte-mug/);
      expect(production.output).toMatch(/9000000002/);
      expect(production.output).toMatch(/9000000001/);

      const fixture = runAstroBuild(
        projectDir,
        {
          KARAFT_PRODUCTION: undefined,
          PROD: undefined,
        },
        'dist-fixture-mismatch',
      );
      expect(fixture.status).not.toBe(0);
      expect(fixture.output).toMatch(/speckled-latte-mug/);
      expect(fixture.output).toMatch(/9000000002/);
      expect(fixture.output).toMatch(/9000000001/);
    },
    BUILD_TIMEOUT_MS * 2,
  );
});
