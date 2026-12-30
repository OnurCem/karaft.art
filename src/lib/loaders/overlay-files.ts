import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { parse as parseYaml } from 'yaml';
import { assertOverlayBuyUrl } from '../etsy/share-save';
import {
  createPieceOverlaySchema,
  type PieceOverlay,
} from '../schemas/overlay';

const FRONTMATTER_PATTERN = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/;

export interface ParsedOverlayFile {
  slug: string;
  filePath: string;
  overlay: PieceOverlay;
  body: string;
  raw: string;
}

export function parseOverlayMarkdown(
  raw: string,
  filename: string,
): { data: Record<string, unknown>; body: string } {
  const match = FRONTMATTER_PATTERN.exec(raw);
  if (!match) {
    throw new Error(`Overlay ${filename} is missing YAML frontmatter.`);
  }

  const parsed: unknown = parseYaml(match[1] ?? '');
  if (parsed === null || parsed === undefined) {
    return { data: {}, body: match[2] ?? '' };
  }
  if (typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`Overlay ${filename} frontmatter must be a YAML mapping.`);
  }

  return { data: parsed as Record<string, unknown>, body: match[2] ?? '' };
}

export async function readOverlayFiles(
  directory: string,
  projectRoot: string,
): Promise<ParsedOverlayFile[]> {
  let filenames: string[] = [];

  try {
    filenames = (await readdir(directory))
      .filter((name) => name.endsWith('.md'))
      .sort();
  } catch (error) {
    if (isNotFoundError(error)) {
      return [];
    }
    throw error;
  }

  const overlays: ParsedOverlayFile[] = [];

  for (const filename of filenames) {
    const absolutePath = path.join(directory, filename);
    const filePath = path.relative(projectRoot, absolutePath).split(path.sep).join('/');
    const raw = await readFile(absolutePath, 'utf8');
    const { data, body } = parseOverlayMarkdown(raw, filename);
    const slug = filename.replace(/\.md$/, '');
    let overlay: PieceOverlay;
    try {
      overlay = createPieceOverlaySchema(slug).parse(data);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(`Overlay ${slug}: ${detail}`);
    }
    if (overlay.etsyShareSaveUrl) {
      assertOverlayBuyUrl({
        piece: slug,
        listingId: overlay.etsyListingId,
        url: overlay.etsyShareSaveUrl,
      });
    }

    overlays.push({
      slug,
      filePath,
      overlay,
      body,
      raw,
    });
  }

  return overlays;
}

function isNotFoundError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'ENOENT'
  );
}
