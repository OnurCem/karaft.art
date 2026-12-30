#!/usr/bin/env node
/**
 * Scaffold an editorial overlay for one Etsy listing (ADR 0002, T-008).
 *
 * Reads the local snapshot only. Never calls the Etsy API. Never sets `mature`;
 * Onur sets that flag by hand. Care flags stay unverified (`careVerified: false`).
 *
 * Usage: npm run new-piece -- <listingId>
 */

import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parse as parseYaml } from 'yaml';

export const FIXTURE_SNAPSHOT_RELATIVE_PATH = 'data/fixtures/etsy-snapshot.json';
export const LIVE_SNAPSHOT_RELATIVE_PATH = 'data/etsy/snapshot.json';
export const DEFAULT_PIECES_RELATIVE_PATH = 'src/content/pieces';

const FRONTMATTER_PATTERN = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/;
const DIGIT_ID_PATTERN = /^\d+$/;
const PLACEHOLDER = 'TODO';

const CATEGORY_KEYWORDS = [
  { category: 'plates', words: ['saucer', 'saucers', 'plate', 'plates'] },
  { category: 'mugs', words: ['mug', 'mugs'] },
  { category: 'cups', words: ['cup', 'cups'] },
];

/** Etsy taxonomy 1634 is used for plates and saucers in the fixture catalog. */
const TAXONOMY_CATEGORY_HINTS = new Map([[1634, 'plates']]);

export class NewPieceError extends Error {
  /**
   * @param {string} message
   * @param {{ code?: string, exitCode?: number }} [options]
   */
  constructor(message, options = {}) {
    super(message);
    this.name = 'NewPieceError';
    this.code = options.code ?? 'NEW_PIECE_FAILED';
    this.exitCode = options.exitCode ?? 1;
  }
}

/**
 * @param {unknown} value
 * @returns {string}
 */
export function requireNumericListingId(value) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new NewPieceError('Listing ID is required and must be numeric.', {
      code: 'INVALID_ID',
    });
  }

  const listingId = value.trim();
  if (!DIGIT_ID_PATTERN.test(listingId)) {
    throw new NewPieceError(`Listing ID must be numeric; received "${listingId}".`, {
      code: 'INVALID_ID',
    });
  }

  return listingId;
}

/**
 * @param {unknown} value
 * @returns {string}
 */
export function toDigitId(value) {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0) {
    return String(value);
  }
  if (typeof value === 'string' && DIGIT_ID_PATTERN.test(value)) {
    return value;
  }
  throw new NewPieceError(`Invalid listing ID in snapshot or overlay: ${String(value)}`, {
    code: 'INVALID_ID',
  });
}

/**
 * Lowercase, hyphenated slug derived from the listing title.
 *
 * @param {string} title
 * @returns {string}
 */
export function slugFromTitle(title) {
  const slug = title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  if (slug === '') {
    throw new NewPieceError(`Could not derive a slug from title "${title}".`, {
      code: 'INVALID_SLUG',
    });
  }

  return slug;
}

/**
 * @param {string} text
 * @returns {'mugs' | 'cups' | 'plates' | null}
 */
function categoryFromText(text) {
  const tokens = text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

  for (const { category, words } of CATEGORY_KEYWORDS) {
    if (tokens.some((token) => words.includes(token))) {
      return /** @type {'mugs' | 'cups' | 'plates'} */ (category);
    }
  }

  return null;
}

/**
 * Category hint from snapshot tags, title, taxonomy_id, and shop_section_id.
 * Tags and title win over taxonomy because 1633 covers both mugs and cups.
 *
 * @param {{
 *   listingId: string,
 *   title: string,
 *   tags?: string[],
 *   taxonomy_id?: number | null,
 *   shop_section_id?: string | number | null,
 * }} listing
 * @returns {{ category: 'mugs' | 'cups' | 'plates', sources: string[] }}
 */
export function hintCategory(listing) {
  /** @type {string[]} */
  const sources = [];
  /** @type {'mugs' | 'cups' | 'plates' | null} */
  let category = null;

  for (const tag of listing.tags ?? []) {
    const hinted = categoryFromText(tag);
    if (hinted) {
      category = hinted;
      sources.push(`tags (${tag})`);
      break;
    }
  }

  if (!category) {
    const hinted = categoryFromText(listing.title);
    if (hinted) {
      category = hinted;
      sources.push(`title (${listing.title})`);
    }
  }

  if (listing.taxonomy_id != null) {
    sources.push(`taxonomy_id ${listing.taxonomy_id}`);
    if (!category) {
      category = TAXONOMY_CATEGORY_HINTS.get(listing.taxonomy_id) ?? null;
    }
  }

  if (listing.shop_section_id != null && listing.shop_section_id !== '') {
    sources.push(`shop_section_id ${toDigitId(listing.shop_section_id)}`);
  }

  if (!category) {
    throw new NewPieceError(
      `Could not derive a category hint for listing ID ${listing.listingId}. Confirm category by hand.`,
      { code: 'CATEGORY_HINT_MISSING' },
    );
  }

  return { category, sources };
}

/**
 * Same snapshot selection as the T-005 content loader (ADR 0001).
 *
 * @param {string} projectRoot
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {string}
 */
export function resolveSnapshotPath(projectRoot, env = process.env) {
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

/**
 * @param {string} snapshotPath
 * @returns {{ listings: Array<Record<string, unknown>> }}
 */
export function readSnapshot(snapshotPath) {
  if (!existsSync(snapshotPath)) {
    throw new NewPieceError(`Etsy snapshot not found at ${snapshotPath}`, {
      code: 'SNAPSHOT_MISSING',
    });
  }

  let parsed;
  try {
    parsed = JSON.parse(readFileSync(snapshotPath, 'utf8'));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new NewPieceError(`Etsy snapshot at ${snapshotPath} is not valid JSON: ${message}`, {
      code: 'SNAPSHOT_INVALID',
    });
  }

  if (parsed === null || typeof parsed !== 'object' || !Array.isArray(parsed.listings)) {
    throw new NewPieceError(`Etsy snapshot at ${snapshotPath} is missing a listings array.`, {
      code: 'SNAPSHOT_INVALID',
    });
  }

  return parsed;
}

/**
 * @param {string} piecesDir
 * @returns {Promise<Array<{ slug: string, listingId: string, filePath: string }>>}
 */
export async function readExistingOverlays(piecesDir) {
  let filenames = [];
  try {
    filenames = (await readdir(piecesDir)).filter((name) => name.endsWith('.md')).sort();
  } catch (error) {
    if (isNotFoundError(error)) {
      return [];
    }
    throw error;
  }

  /** @type {Array<{ slug: string, listingId: string, filePath: string }>} */
  const overlays = [];

  for (const filename of filenames) {
    const filePath = path.join(piecesDir, filename);
    const raw = await readFile(filePath, 'utf8');
    const match = FRONTMATTER_PATTERN.exec(raw);
    if (!match) {
      throw new NewPieceError(`Overlay ${filename} is missing YAML frontmatter.`, {
        code: 'OVERLAY_INVALID',
      });
    }

    const parsed = parseYaml(match[1] ?? '');
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new NewPieceError(`Overlay ${filename} frontmatter must be a YAML mapping.`, {
        code: 'OVERLAY_INVALID',
      });
    }

    overlays.push({
      slug: filename.replace(/\.md$/, ''),
      listingId: toDigitId(/** @type {{ etsyListingId?: unknown }} */ (parsed).etsyListingId),
      filePath,
    });
  }

  return overlays;
}

/**
 * @param {{
 *   listingId: string,
 *   listing: Record<string, unknown>,
 *   category: 'mugs' | 'cups' | 'plates',
 *   sources: string[],
 * }} input
 * @returns {string}
 */
export function renderOverlayMarkdown({ listingId, listing, category, sources }) {
  const title = String(listing.title ?? '');
  const sourceText = sources.length > 0 ? sources.join(', ') : 'snapshot data';

  return `---
etsyListingId: "${listingId}"
# Category hint from ${sourceText}. Confirm before publishing.
category: ${category}
glaze: ${PLACEHOLDER}
specLine: ${PLACEHOLDER}
specifications:
  capacity: ${PLACEHOLDER}
  clayAndFiring: ${PLACEHOLDER}
care:
  foodSafe: false
  leadFree: false
  microwaveSafe: false
  dishwasherSafe: false
careVerified: false
pairsWith: []
featured: false
sortOrder: 0
# mature: false  # Set by hand. Never derived from Etsy data.
---

TODO: write the original story for ${title}. Do not paste the Etsy description.
`;
}

/**
 * @param {{
 *   listingId: string,
 *   projectRoot: string,
 *   piecesDir?: string,
 *   snapshotPath?: string,
 *   env?: NodeJS.ProcessEnv,
 * }} options
 * @returns {Promise<{ slug: string, filePath: string, listingId: string, category: string }>}
 */
export async function createPieceOverlay(options) {
  const listingId = requireNumericListingId(options.listingId);
  const projectRoot = options.projectRoot;
  const piecesDir =
    options.piecesDir ?? path.resolve(projectRoot, DEFAULT_PIECES_RELATIVE_PATH);
  const snapshotPath = options.snapshotPath ?? resolveSnapshotPath(projectRoot, options.env);

  const snapshot = readSnapshot(snapshotPath);
  const listing = snapshot.listings.find((entry) => {
    try {
      return toDigitId(entry.listing_id) === listingId;
    } catch {
      return false;
    }
  });

  if (!listing) {
    throw new NewPieceError(`Unknown listing ID ${listingId}.`, {
      code: 'UNKNOWN_LISTING',
    });
  }

  if (typeof listing.title !== 'string' || listing.title.trim() === '') {
    throw new NewPieceError(`Listing ID ${listingId} is missing a title in the snapshot.`, {
      code: 'SNAPSHOT_INVALID',
    });
  }

  const overlays = await readExistingOverlays(piecesDir);
  const existingForId = overlays.find((overlay) => overlay.listingId === listingId);
  if (existingForId) {
    throw new NewPieceError(
      `Listing ID ${listingId} already has an overlay at ${existingForId.slug}.md. Refusing to overwrite.`,
      { code: 'OVERLAY_EXISTS' },
    );
  }

  const slug = slugFromTitle(listing.title);
  const existingForSlug = overlays.find((overlay) => overlay.slug === slug);
  const targetPath = path.join(piecesDir, `${slug}.md`);
  if (existingForSlug || existsSync(targetPath)) {
    throw new NewPieceError(
      `Slug "${slug}" derived from listing ID ${listingId} already exists. Choose a unique slug by hand.`,
      { code: 'SLUG_COLLISION' },
    );
  }

  const { category, sources } = hintCategory({
    listingId,
    title: listing.title,
    tags: Array.isArray(listing.tags) ? listing.tags.map(String) : [],
    taxonomy_id: typeof listing.taxonomy_id === 'number' ? listing.taxonomy_id : null,
    shop_section_id:
      listing.shop_section_id == null ? null : /** @type {string | number} */ (listing.shop_section_id),
  });

  const markdown = renderOverlayMarkdown({
    listingId,
    listing,
    category,
    sources,
  });

  await mkdir(piecesDir, { recursive: true });

  try {
    await writeFile(targetPath, markdown, { encoding: 'utf8', flag: 'wx' });
  } catch (error) {
    if (isExistError(error)) {
      throw new NewPieceError(
        `Slug "${slug}" derived from listing ID ${listingId} already exists. Choose a unique slug by hand.`,
        { code: 'SLUG_COLLISION' },
      );
    }
    throw error;
  }

  return { slug, filePath: targetPath, listingId, category };
}

/**
 * @param {string[]} argv
 * @returns {{ listingId: string | undefined, piecesDir?: string, snapshotPath?: string }}
 */
export function parseArgs(argv) {
  /** @type {{ listingId: string | undefined, piecesDir?: string, snapshotPath?: string }} */
  const parsed = { listingId: undefined };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--pieces-dir') {
      parsed.piecesDir = argv[index + 1];
      index += 1;
      continue;
    }
    if (arg === '--snapshot') {
      parsed.snapshotPath = argv[index + 1];
      index += 1;
      continue;
    }
    if (arg?.startsWith('--')) {
      throw new NewPieceError(`Unknown option ${arg}.`, { code: 'INVALID_ARGS' });
    }
    if (parsed.listingId !== undefined) {
      throw new NewPieceError('Pass a single numeric listing ID.', { code: 'INVALID_ARGS' });
    }
    parsed.listingId = arg;
  }

  return parsed;
}

/**
 * @param {unknown} error
 * @returns {boolean}
 */
function isNotFoundError(error) {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
}

/**
 * @param {unknown} error
 * @returns {boolean}
 */
function isExistError(error) {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'EEXIST';
}

async function main() {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

  try {
    const args = parseArgs(process.argv.slice(2));
    if (args.listingId === undefined) {
      throw new NewPieceError('Usage: npm run new-piece -- <listingId>', {
        code: 'INVALID_ARGS',
      });
    }

    const result = await createPieceOverlay({
      listingId: args.listingId,
      projectRoot: repoRoot,
      piecesDir: args.piecesDir
        ? path.resolve(args.piecesDir)
        : process.env.NEW_PIECE_PIECES_DIR
          ? path.resolve(process.env.NEW_PIECE_PIECES_DIR)
          : undefined,
      snapshotPath: args.snapshotPath ? path.resolve(args.snapshotPath) : undefined,
    });

    const relativePath = path.relative(repoRoot, result.filePath).split(path.sep).join('/');
    console.log(`Created ${relativePath} for listing ID ${result.listingId}.`);
    console.log(`Category hint: ${result.category}. careVerified is false. Review the overlay before publishing.`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(message);
    process.exitCode = error instanceof NewPieceError ? error.exitCode : 1;
  }
}

const invokedDirectly =
  process.argv[1] != null && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (invokedDirectly) {
  await main();
}
