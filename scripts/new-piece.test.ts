import { spawnSync } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { pieceOverlaySchema } from '../src/lib/schemas';
import { parseOverlayMarkdown } from '../src/lib/loaders/overlay-files';
import {
  createPieceOverlay,
  createWrittenOverlaySchema,
  slugFromTitle,
} from './new-piece.mjs';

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

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

async function makePiecesDir(): Promise<string> {
  const dir = await makeTempDir('karaft-new-piece-');
  await cp(fixturePiecesDir, dir, { recursive: true });
  return dir;
}

async function writeMutatedSnapshot(
  mutate: (listing: Record<string, unknown>) => void,
): Promise<string> {
  const dir = await makeTempDir('karaft-new-piece-snapshot-');
  const snapshot = JSON.parse(await readFile(fixtureSnapshotPath, 'utf8')) as {
    listings: Array<Record<string, unknown>>;
  };
  const listing = snapshot.listings.find((entry) => String(entry.listing_id) === UNLISTED_LISTING_ID);
  if (!listing) {
    throw new Error(`Fixture listing ${UNLISTED_LISTING_ID} is missing.`);
  }
  mutate(listing);
  const snapshotPath = path.join(dir, 'etsy-snapshot.json');
  await writeFile(snapshotPath, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8');
  return snapshotPath;
}

function runNodeNewPiece(
  listingId: string | undefined,
  piecesDir: string,
  snapshotPath = fixtureSnapshotPath,
): { status: number | null; stdout: string; stderr: string } {
  const args = [scriptPath];
  if (listingId !== undefined) {
    args.push(listingId);
  }
  args.push('--pieces-dir', piecesDir, '--snapshot', snapshotPath);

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

function runNpmNewPiece(
  listingId: string,
  piecesDir: string,
): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync(
    'npm',
    ['run', 'new-piece', '--', listingId, '--pieces-dir', piecesDir, '--snapshot', fixtureSnapshotPath],
    {
      cwd: repoRoot,
      encoding: 'utf8',
      env: {
        ...process.env,
        ETSY_SNAPSHOT: 'fixtures',
      },
    },
  );

  return {
    status: result.status,
    stdout: result.stdout,
    stderr: result.stderr,
  };
}

async function readValidatedOverlay(piecesDir: string, slug: string) {
  const overlayPath = path.join(piecesDir, `${slug}.md`);
  const raw = await readFile(overlayPath, 'utf8');
  const { data } = parseOverlayMarkdown(raw, `${slug}.md`);
  return { raw, data, overlay: pieceOverlaySchema.parse(data) };
}

describe('npm run new-piece', () => {
  it('creates a schema-valid overlay from the fixture snapshot with careVerified false', async () => {
    const piecesDir = await makePiecesDir();
    const result = runNpmNewPiece(UNLISTED_LISTING_ID, piecesDir);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain(UNLISTED_LISTING_ID);

    const { raw, data, overlay } = await readValidatedOverlay(piecesDir, UNLISTED_SLUG);

    expect(overlay.etsyListingId).toBe(UNLISTED_LISTING_ID);
    expect(overlay.category).toBe('cups');
    expect(overlay.careVerified).toBe(false);
    expect(overlay.mature).toBe(false);
    expect(data.mature).toBeUndefined();
    expect(raw).toMatch(/# mature:/);
    expect(raw).toMatch(/category hint/i);
    expect(raw).not.toMatch(/tags \(cup\)/);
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

    const result = runNodeNewPiece(EXISTING_LISTING_ID, piecesDir);

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(EXISTING_LISTING_ID);
    expect(await readFile(overlayPath, 'utf8')).toBe(before);
    expect(existsSync(path.join(piecesDir, `${UNLISTED_SLUG}.md`))).toBe(false);
  });

  it('rejects an unknown listing ID and names the ID', async () => {
    const piecesDir = await makePiecesDir();
    const unknownId = '9000000999';
    const result = runNodeNewPiece(unknownId, piecesDir);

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

    const result = runNodeNewPiece(UNLISTED_LISTING_ID, piecesDir);

    expect(result.status).not.toBe(0);
    expect(result.stderr.toLowerCase()).toContain('slug');
    expect(result.stderr).toContain('Suggested free slug: synthetic-unlisted-cup-2');
    expect(await readFile(collisionPath, 'utf8')).toBe(collidingOverlay);
  });

  it('rejects a non-numeric listing ID', async () => {
    const piecesDir = await makePiecesDir();
    const result = runNodeNewPiece('not-a-listing', piecesDir);

    expect(result.status).not.toBe(0);
    expect(result.stderr.toLowerCase()).toContain('numeric');
  });

  it('never writes mature or extra keys when a tag contains a newline', async () => {
    const piecesDir = await makePiecesDir();
    const snapshotPath = await writeMutatedSnapshot((listing) => {
      listing.tags = ['cup\nmature: true', 'stoneware'];
    });

    const result = runNodeNewPiece(UNLISTED_LISTING_ID, piecesDir, snapshotPath);

    expect(result.status).toBe(0);
    const { raw, data, overlay } = await readValidatedOverlay(piecesDir, UNLISTED_SLUG);
    expect(data.mature).toBeUndefined();
    expect(overlay.mature).toBe(false);
    expect(Object.keys(data).sort()).toEqual(
      [
        'care',
        'careVerified',
        'category',
        'etsyListingId',
        'featured',
        'glaze',
        'pairsWith',
        'sortOrder',
        'specLine',
        'specifications',
      ].sort(),
    );
    expect(raw).not.toMatch(/^mature:/m);
    expect(raw).toContain('# Category hint from tags, taxonomy_id, shop_section_id.');
  });

  it('writes valid YAML when the listing title has a trailing newline', async () => {
    const piecesDir = await makePiecesDir();
    const snapshotPath = await writeMutatedSnapshot((listing) => {
      listing.title = 'Synthetic Unlisted Cup\n';
      listing.tags = ['stoneware'];
    });

    const result = runNodeNewPiece(UNLISTED_LISTING_ID, piecesDir, snapshotPath);

    expect(result.status).toBe(0);
    const { raw, overlay } = await readValidatedOverlay(piecesDir, UNLISTED_SLUG);
    expect(overlay.careVerified).toBe(false);
    expect(raw.endsWith('\n')).toBe(true);
    expect(raw).toContain('TODO: write the original story for Synthetic Unlisted Cup.');
  });

  it('rejects a buy URL with surrounding whitespace and names the piece', () => {
    const clean = `https://karaftart.etsy.com/listing/${UNLISTED_LISTING_ID}/${UNLISTED_SLUG}`;
    const overlay = {
      etsyListingId: UNLISTED_LISTING_ID,
      category: 'cups',
      glaze: 'Oat',
      specLine: '200 ml',
      specifications: {
        capacity: '200 ml',
        clayAndFiring: 'Stoneware',
      },
      care: {
        foodSafe: false,
        leadFree: false,
        microwaveSafe: false,
        dishwasherSafe: false,
      },
    };
    const cases = [
      { label: 'leading space', url: ` ${clean}` },
      { label: 'trailing space', url: `${clean} ` },
      { label: 'leading tab', url: `\t${clean}` },
      { label: 'trailing tab', url: `${clean}\t` },
      { label: 'leading newline', url: `\n${clean}` },
      { label: 'trailing newline', url: `${clean}\n` },
      { label: 'leading NBSP', url: `\u00A0${clean}` },
      { label: 'trailing NBSP', url: `${clean}\u00A0` },
      { label: 'leading em space', url: `\u2003${clean}` },
      { label: 'trailing em space', url: `${clean}\u2003` },
      { label: 'leading narrow NBSP', url: `\u202F${clean}` },
      { label: 'trailing narrow NBSP', url: `${clean}\u202F` },
      { label: 'leading ideographic space', url: `\u3000${clean}` },
      { label: 'trailing ideographic space', url: `${clean}\u3000` },
    ] as const;

    for (const testCase of cases) {
      const result = createWrittenOverlaySchema(UNLISTED_SLUG).safeParse({
        ...overlay,
        etsyShareSaveUrl: testCase.url,
      });
      expect(result.success, testCase.label).toBe(false);
      expect(
        result.error?.issues.map((issue) => issue.message).join('\n') ?? '',
        testCase.label,
      ).toMatch(
        new RegExp(
          `Piece ${UNLISTED_SLUG} \\(listing ${UNLISTED_LISTING_ID}\\).*etsyShareSaveUrl is missing or not a usable URL`,
        ),
      );
    }
  });

  it('deletes the partial file and exits non-zero when written overlay validation fails', async () => {
    const piecesDir = await makePiecesDir();
    const overlayPath = path.join(piecesDir, `${UNLISTED_SLUG}.md`);

    await expect(
      createPieceOverlay({
        listingId: UNLISTED_LISTING_ID,
        projectRoot: repoRoot,
        piecesDir,
        snapshotPath: fixtureSnapshotPath,
        renderOverlay: () => `---
etsyListingId: "9000000009"
category: cups
glaze: ""
specLine: TODO
specifications:
  capacity: TODO
  clayAndFiring: TODO
care:
  foodSafe: false
  leadFree: false
  microwaveSafe: false
  dishwasherSafe: false
careVerified: false
---
`,
      }),
    ).rejects.toThrow(/schema validation|failed validation|must not set mature/i);

    expect(existsSync(overlayPath)).toBe(false);
  });

  it('caps slugs at 60 characters on a hyphen boundary', () => {
    const slug = slugFromTitle(
      'Handmade Speckled Stoneware Latte Mug With Extra Long Studio Title Words',
    );
    expect(slug.length).toBeLessThanOrEqual(60);
    expect(slug.endsWith('-')).toBe(false);
    expect(slug).toBe('handmade-speckled-stoneware-latte-mug-with-extra-long');
  });

  it('does not call the Etsy API', async () => {
    const source = await readFile(scriptPath, 'utf8');
    expect(source).not.toMatch(/openapi\.etsy\.com/);
    expect(source).not.toMatch(/\bfetch\s*\(/);
  });
});
