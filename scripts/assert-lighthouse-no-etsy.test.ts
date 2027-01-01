import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const scannerPath = path.join(repoRoot, 'scripts/assert-lighthouse-no-etsy.mjs');
const workflowPath = path.join(repoRoot, '.github/workflows/ci.yml');

const EXPECTED_URLS = [
  'http://localhost:4173/',
  'http://localhost:4173/mugs/',
  'http://localhost:4173/pieces/speckled-latte-mug/',
] as const;

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function makeTempDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'karaft-lhci-'));
  tempDirs.push(dir);
  mkdirSync(path.join(dir, '.lighthouseci'), { recursive: true });
  mkdirSync(path.join(dir, 'lighthouse-reports'), { recursive: true });
  return dir;
}

function lighthouseReport(
  url: string,
  networkUrls: string[] = [url],
): Record<string, unknown> {
  return {
    lighthouseVersion: '13.9.0',
    requestedUrl: url,
    finalUrl: url,
    finalDisplayedUrl: url,
    audits: {
      'network-requests': {
        details: {
          items: networkUrls.map((item) => ({ url: item })),
        },
      },
    },
  };
}

function writeCompleteReports(
  dir: string,
  mutate?: (report: Record<string, unknown>, url: string, run: number) => void,
): void {
  let index = 0;
  for (const url of EXPECTED_URLS) {
    for (let run = 0; run < 3; run += 1) {
      const report = lighthouseReport(url);
      mutate?.(report, url, run);
      const filename = `lhr-${index}.json`;
      writeFileSync(
        path.join(dir, '.lighthouseci', filename),
        `${JSON.stringify(report)}\n`,
      );
      writeFileSync(
        path.join(dir, 'lighthouse-reports', `localhost-${index}.report.json`),
        `${JSON.stringify(report)}\n`,
      );
      index += 1;
    }
  }
  writeFileSync(
    path.join(dir, '.lighthouseci', 'assertion-results.json'),
    `${JSON.stringify({ passed: true })}\n`,
  );
}

function runScanner(cwd: string): { status: number | null; output: string } {
  const result = spawnSync(process.execPath, [scannerPath], {
    cwd,
    encoding: 'utf8',
  });
  return {
    status: result.status,
    output: `${result.stdout ?? ''}${result.stderr ?? ''}`,
  };
}

describe('Lighthouse Etsy request scanner', () => {
  it('requires all expected reports and their network-request data', () => {
    const complete = makeTempDir();
    writeCompleteReports(complete);
    const passed = runScanner(complete);
    expect(passed.status, passed.output).toBe(0);

    const missingReport = makeTempDir();
    writeCompleteReports(missingReport);
    rmSync(path.join(missingReport, '.lighthouseci', 'lhr-0.json'));
    rmSync(path.join(missingReport, 'lighthouse-reports', 'localhost-0.report.json'));
    const missing = runScanner(missingReport);
    expect(missing.status, missing.output).not.toBe(0);

    const missingNetwork = makeTempDir();
    writeCompleteReports(missingNetwork, (report) => {
      report.audits = {};
    });
    const noNetwork = runScanner(missingNetwork);
    expect(noNetwork.status, noNetwork.output).not.toBe(0);

    const skippedNonReport = makeTempDir();
    writeFileSync(
      path.join(skippedNonReport, '.lighthouseci', 'assertion-results.json'),
      `${JSON.stringify({ lighthouseVersion: undefined, audits: undefined })}\n`,
    );
    const onlyNoise = runScanner(skippedNonReport);
    expect(onlyNoise.status, onlyNoise.output).not.toBe(0);
  });

  it('fails the CI artifact upload when no Lighthouse reports are found', () => {
    const workflow = readFileSync(workflowPath, 'utf8');
    expect(workflow).toMatch(/if-no-files-found:\s*error/);
    expect(workflow).not.toMatch(/if-no-files-found:\s*warn/);
  });
});
