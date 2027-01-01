import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'node-html-parser';
import { afterEach, describe, expect, it } from 'vitest';
import {
  formatComplianceIssues,
  scanHtmlForEtsyCompliance,
} from '../src/lib/etsy/link-compliance';
import {
  CONTACT_EMAIL_PLACEHOLDER,
  HOSTING_PROVIDER_PLACEHOLDER,
  LEGAL_NAME_PLACEHOLDER,
} from '../src/lib/legal';
import { linkNodeModulesWithIsolatedCaches } from './temp-astro-project';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const astroBin = path.join(repoRoot, 'node_modules/.bin/astro');
const BUILD_TIMEOUT_MS = 120_000;
const REQUIRED_PAGES = ['404.html', 'terms/index.html', 'privacy/index.html'] as const;

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
  );
});

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), 'karaft-prod-compliance-'));
  tempDirs.push(dir);
  return dir;
}

async function copyProject(): Promise<string> {
  const dir = await makeTempDir();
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
      .replaceAll(CONTACT_EMAIL_PLACEHOLDER, 'owner-supplied contact address')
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

function collectFiles(directory: string, predicate: (name: string) => boolean): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const filePath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectFiles(filePath, predicate));
      continue;
    }
    if (predicate(entry.name)) {
      files.push(filePath);
    }
  }
  return files.sort();
}

function runAstroBuild(
  projectDir: string,
  env: NodeJS.ProcessEnv,
): { status: number | null; output: string; outDir: string } {
  const result = spawnSync(astroBin, ['build', '--outDir', 'dist'], {
    cwd: projectDir,
    encoding: 'utf8',
    timeout: BUILD_TIMEOUT_MS,
    env: {
      ...process.env,
      ASTRO_TELEMETRY_DISABLED: '1',
      ...env,
    },
  });
  return {
    status: result.status,
    output: `${result.stdout ?? ''}${result.stderr ?? ''}`,
    outDir: path.join(projectDir, 'dist'),
  };
}

describe('production-mode Etsy compliance scan', () => {
  it(
    'cannot run the committed launch build in CI without approved legal copy and a live snapshot',
    async () => {
      const projectDir = await copyProject();
      const result = runAstroBuild(projectDir, {
        KARAFT_PRODUCTION: 'true',
        ETSY_SNAPSHOT: undefined,
      });
      expect(result.status).not.toBe(0);
      expect(result.output).toMatch(
        /not approved for production|fixture snapshot|snapshot is missing/i,
      );
    },
    BUILD_TIMEOUT_MS,
  );

  it(
    'scans a production-mode build that CI can produce without secrets',
    async () => {
      const projectDir = await copyProject();
      await approveLegalCopy(projectDir);
      await confirmCareClaimsInTempCopy(projectDir);
      const snapshotPath = path.join(projectDir, 'catalog-snapshot.json');
      await writeFile(
        snapshotPath,
        await readFile(path.join(projectDir, 'data/fixtures/etsy-snapshot.json')),
      );

      const result = runAstroBuild(projectDir, {
        KARAFT_PRODUCTION: 'true',
        ETSY_SNAPSHOT: snapshotPath,
      });
      expect(result.status, result.output).toBe(0);

      for (const page of REQUIRED_PAGES) {
        expect(existsSync(path.join(result.outDir, page)), page).toBe(true);
      }

      const pages = collectFiles(result.outDir, (name) => name.endsWith('.html'));
      const css = collectFiles(result.outDir, (name) => name.endsWith('.css'))
        .map((file) => readFileSync(file, 'utf8'))
        .join('\n');
      const failures: string[] = [];

      for (const pageFile of pages) {
        const html = readFileSync(pageFile, 'utf8');
        const root = parse(html);
        const scripts: string[] = [];
        for (const script of root.querySelectorAll('script[src]')) {
          const src = script.getAttribute('src') ?? '';
          if (src.startsWith('/')) {
            const scriptPath = path.join(result.outDir, src.slice(1));
            if (existsSync(scriptPath)) {
              scripts.push(readFileSync(scriptPath, 'utf8'));
            }
          }
        }
        failures.push(
          ...formatComplianceIssues(
            scanHtmlForEtsyCompliance({
              html,
              page: path.relative(result.outDir, pageFile),
              css,
              scripts,
            }),
          ),
        );
      }

      expect(failures).toEqual([]);
    },
    BUILD_TIMEOUT_MS,
  );
});
