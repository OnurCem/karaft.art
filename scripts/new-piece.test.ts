import { spawnSync } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { pieceOverlaySchema } from '../src/lib/schemas';
import { parseOverlayMarkdown } from '../src/lib/loaders/overlay-files';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const scriptPath = path.join(repoRoot, 'scripts/new-piece.mjs');
const fixtureSnapshotPath = path.join(repoRoot, 'data/fixtures/etsy-snapshot.json');
const fixturePiecesDir = path.join(repoRoot, 'src/content/pieces');
const UNLISTED_LISTING_ID = '9000000009';
const UNLISTED_SLUG = 'synthetic-unlisted-cup';
const EXISTING_LISTING_ID = '9000000001';
const EXISTING_SLUG = 'speckled-latte-mug';

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function makePiecesDir(): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), 'karaft-new-piece-'));
  tempDirs.push(dir);
  await cp(fixturePiecesDir, dir, { recursive: true });
  return dir;
}

function runNewPiece(
  listingId: string | undefined,
  piecesDir: string,
): { status: number | null; stdout: string; stderr: string } {
  const args = [scriptPath];
  if (listingId !== undefined) {
    args.push(listingId);
  }
  args.push('--pieces-dir', piecesDir, '--snapshot', fixtureSnapshotPath);

  const result = spawnSync(process.execPath, args, {
    cwd: repoRoot,
    encoding: 'utf8',
    env: {
      ...process.env,
      ETSY_SNAPSHOT: 'fixtures',
    },
  });

  return {
    status: result.status,
    stdout: result.stdout,
    stderr: result.stderr,
  };
}

describe('npm run new-piece', () => {
  it('creates a schema-valid overlay from the fixture snapshot with careVerified false', async () => {
    const piecesDir = await makePiecesDir();
    const result = runNewPiece(UNLISTED_LISTING_ID, piecesDir);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain(UNLISTED_LISTING_ID);

    const overlayPath = path.join(piecesDir, `${UNLISTED_SLUG}.md`);
    expect(existsSync(overlayPath)).toBe(true);

    const raw = await readFile(overlayPath, 'utf8');
    const { data } = parseOverlayMarkdown(raw, `${UNLISTED_SLUG}.md`);
    const overlay = pieceOverlaySchema.parse(data);

    expect(overlay.etsyListingId).toBe(UNLISTED_LISTING_ID);
    expect(overlay.category).toBe('cups');
    expect(overlay.careVerified).toBe(false);
    expect(overlay.mature).toBe(false);
    expect(data.mature).toBeUndefined();
    expect(raw).toMatch(/# mature:/);
    expect(raw).toMatch(/category hint/i);
    expect(overlay.care).toEqual({
      foodSafe: false,
      leadFree: false,
      microwaveSafe: false,
      dishwasherSafe: false,
    });
  });

  it('refuses an existing listing ID without overwriting the overlay', async () => {
    const piecesDir = await makePiecesDir();
    const overlayPath = path.join(piecesDir, `${EXISTING_SLUG}.md`);
    const before = await readFile(overlayPath, 'utf8');

    const result = runNewPiece(EXISTING_LISTING_ID, piecesDir);

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(EXISTING_LISTING_ID);
    expect(await readFile(overlayPath, 'utf8')).toBe(before);
    expect(existsSync(path.join(piecesDir, `${UNLISTED_SLUG}.md`))).toBe(false);
  });

  it('rejects an unknown listing ID and names the ID', async () => {
    const piecesDir = await makePiecesDir();
    const unknownId = '9000000999';
    const result = runNewPiece(unknownId, piecesDir);

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(unknownId);
    expect(existsSync(path.join(piecesDir, `${UNLISTED_SLUG}.md`))).toBe(false);
  });

  it('refuses a slug collision without overwriting the existing file', async () => {
    const piecesDir = await makePiecesDir();
    const collisionPath = path.join(piecesDir, `${UNLISTED_SLUG}.md`);
    const collidingOverlay = `---
etsyListingId: "9000000011"
category: cups
glaze: Collision Glaze
specLine: Collision
specifications:
  capacity: 100 ml
  clayAndFiring: Stoneware
care:
  foodSafe: false
  leadFree: false
  microwaveSafe: false
  dishwasherSafe: false
careVerified: false
pairsWith: []
featured: false
sortOrder: 0
---

Existing overlay that already uses the slug derived from Synthetic Unlisted Cup.
`;
    await writeFile(collisionPath, collidingOverlay, 'utf8');

    const result = runNewPiece(UNLISTED_LISTING_ID, piecesDir);

    expect(result.status).not.toBe(0);
    expect(result.stderr.toLowerCase()).toContain('slug');
    expect(await readFile(collisionPath, 'utf8')).toBe(collidingOverlay);
  });

  it('rejects a non-numeric listing ID', async () => {
    const piecesDir = await makePiecesDir();
    const result = runNewPiece('not-a-listing', piecesDir);

    expect(result.status).not.toBe(0);
    expect(result.stderr.toLowerCase()).toContain('numeric');
  });

  it('does not call the Etsy API', async () => {
    const source = await readFile(scriptPath, 'utf8');
    expect(source).not.toMatch(/openapi\.etsy\.com/);
    expect(source).not.toMatch(/\bfetch\s*\(/);
  });
});
