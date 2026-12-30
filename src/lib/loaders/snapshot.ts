import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { etsySnapshotSchema, type EtsySnapshot } from '../schemas/snapshot';

export const FIXTURE_SNAPSHOT_RELATIVE_PATH = 'data/fixtures/etsy-snapshot.json';
export const LIVE_SNAPSHOT_RELATIVE_PATH = 'data/etsy/snapshot.json';

/**
 * ADR 0001: development and CI use the fixture snapshot when
 * `ETSY_SNAPSHOT=fixtures` or when no live snapshot exists.
 */
export function resolveSnapshotPath(
  projectRoot: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const selection = env.ETSY_SNAPSHOT?.trim();
  if (selection === 'fixtures') {
    return path.resolve(projectRoot, FIXTURE_SNAPSHOT_RELATIVE_PATH);
  }
  if (selection && selection !== 'live') {
    return path.resolve(projectRoot, selection);
  }

  const livePath = path.resolve(projectRoot, LIVE_SNAPSHOT_RELATIVE_PATH);
  if (selection === 'live' || existsSync(livePath)) {
    return livePath;
  }

  return path.resolve(projectRoot, FIXTURE_SNAPSHOT_RELATIVE_PATH);
}

export function readSnapshotFile(snapshotPath: string): EtsySnapshot {
  if (!existsSync(snapshotPath)) {
    throw new Error(`Etsy snapshot not found at ${snapshotPath}`);
  }

  const raw: unknown = JSON.parse(readFileSync(snapshotPath, 'utf8'));
  return etsySnapshotSchema.parse(raw);
}
