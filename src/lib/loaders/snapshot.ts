import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { isKaraftProductionBuild } from '../legal';
import {
  assertKaraftPreviewBuildMode,
  isKaraftPreviewBuild,
  previewLiveSnapshotError,
} from '../preview';
import { etsySnapshotSchema, type EtsySnapshot } from '../schemas/snapshot';

export const FIXTURE_SNAPSHOT_RELATIVE_PATH = 'data/fixtures/etsy-snapshot.json';
export const LIVE_SNAPSHOT_RELATIVE_PATH = 'data/etsy/snapshot.json';

export function fixtureSnapshotPath(projectRoot: string): string {
  return path.resolve(projectRoot, FIXTURE_SNAPSHOT_RELATIVE_PATH);
}

export function isFixtureSnapshotPath(
  snapshotPath: string,
  projectRoot: string,
): boolean {
  return path.resolve(snapshotPath) === fixtureSnapshotPath(projectRoot);
}

export function productionFixtureSnapshotError(): string {
  return 'Production builds cannot use the fixture snapshot. Provide a live catalog snapshot at data/etsy/snapshot.json or an explicit non-fixture ETSY_SNAPSHOT path.';
}

export function productionMissingSnapshotError(snapshotPath: string): string {
  return `Production catalog snapshot is missing at ${snapshotPath}.`;
}

/**
 * ADR 0001: development and CI use the fixture snapshot when
 * `ETSY_SNAPSHOT=fixtures` or when no live snapshot exists.
 * Production builds never fall back to fixtures and fail if the snapshot
 * is missing or is the fixture file.
 */
export function resolveSnapshotPath(
  projectRoot: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const selection = env.ETSY_SNAPSHOT?.trim();
  const production = isKaraftProductionBuild(env);
  const livePath = path.resolve(projectRoot, LIVE_SNAPSHOT_RELATIVE_PATH);

  assertKaraftPreviewBuildMode(env);

  if (isKaraftPreviewBuild(env)) {
    if (selection && selection !== 'fixtures') {
      throw new Error(previewLiveSnapshotError());
    }
    return fixtureSnapshotPath(projectRoot);
  }

  if (production) {
    if (!selection || selection === 'fixtures') {
      throw new Error(productionFixtureSnapshotError());
    }

    const snapshotPath =
      selection === 'live' ? livePath : path.resolve(projectRoot, selection);

    if (isFixtureSnapshotPath(snapshotPath, projectRoot)) {
      throw new Error(productionFixtureSnapshotError());
    }
    if (!existsSync(snapshotPath)) {
      throw new Error(productionMissingSnapshotError(snapshotPath));
    }
    return snapshotPath;
  }

  if (selection === 'fixtures') {
    return fixtureSnapshotPath(projectRoot);
  }
  if (selection && selection !== 'live') {
    return path.resolve(projectRoot, selection);
  }

  if (selection === 'live' || existsSync(livePath)) {
    return livePath;
  }

  return fixtureSnapshotPath(projectRoot);
}

export function readSnapshotFile(snapshotPath: string): EtsySnapshot {
  if (!existsSync(snapshotPath)) {
    throw new Error(`Etsy snapshot not found at ${snapshotPath}`);
  }

  const raw: unknown = JSON.parse(readFileSync(snapshotPath, 'utf8'));
  return etsySnapshotSchema.parse(raw);
}
