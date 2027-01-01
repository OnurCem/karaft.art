import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  fixtureSnapshotPath,
  productionFixtureSnapshotError,
  productionMissingSnapshotError,
  resolveSnapshotPath,
} from './snapshot';

const projectRoot = '/tmp/karaft-snapshot-root';

describe('snapshot path resolution', () => {
  it('falls back to the fixture snapshot outside production', () => {
    expect(resolveSnapshotPath(projectRoot, {})).toBe(
      fixtureSnapshotPath(projectRoot),
    );
    expect(
      resolveSnapshotPath(projectRoot, { ETSY_SNAPSHOT: 'fixtures' }),
    ).toBe(fixtureSnapshotPath(projectRoot));
  });

  it('fails a production build that would use the fixture snapshot', () => {
    expect(() =>
      resolveSnapshotPath(projectRoot, { KARAFT_PRODUCTION: 'true' }),
    ).toThrow(productionFixtureSnapshotError());
    expect(() =>
      resolveSnapshotPath(projectRoot, {
        KARAFT_PRODUCTION: 'true',
        ETSY_SNAPSHOT: 'fixtures',
      }),
    ).toThrow(productionFixtureSnapshotError());
    expect(() =>
      resolveSnapshotPath(projectRoot, {
        PROD: '1',
        ETSY_SNAPSHOT: 'data/fixtures/etsy-snapshot.json',
      }),
    ).toThrow(productionFixtureSnapshotError());
  });

  it('fails a production build when the live snapshot is missing', () => {
    expect(() =>
      resolveSnapshotPath(projectRoot, {
        KARAFT_PRODUCTION: 'true',
        ETSY_SNAPSHOT: 'live',
      }),
    ).toThrow(
      productionMissingSnapshotError(
        path.resolve(projectRoot, 'data/etsy/snapshot.json'),
      ),
    );
  });

  it('forces the fixture snapshot in preview mode even if a live path is requested', () => {
    expect(
      resolveSnapshotPath(projectRoot, { KARAFT_PREVIEW: 'true' }),
    ).toBe(fixtureSnapshotPath(projectRoot));
    expect(
      resolveSnapshotPath(projectRoot, {
        KARAFT_PREVIEW: 'true',
        ETSY_SNAPSHOT: 'fixtures',
      }),
    ).toBe(fixtureSnapshotPath(projectRoot));
    expect(() =>
      resolveSnapshotPath(projectRoot, {
        KARAFT_PREVIEW: 'true',
        ETSY_SNAPSHOT: 'live',
      }),
    ).toThrow(/fixture snapshot only/);
  });

  it('accepts an explicit non-fixture production snapshot path', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'karaft-snapshot-'));
    const snapshotPath = path.join(dir, 'catalog-snapshot.json');
    await writeFile(snapshotPath, '{}\n');

    expect(
      resolveSnapshotPath(dir, {
        KARAFT_PRODUCTION: 'true',
        ETSY_SNAPSHOT: snapshotPath,
      }),
    ).toBe(snapshotPath);
  });
});
