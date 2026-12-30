import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { Loader } from 'astro/loaders';
import { parse as parseYaml } from 'yaml';

const FRONTMATTER_PATTERN = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/;

export interface PiecesOverlayStubLoaderOptions {
  /** Directory of overlay markdown files, relative to the project root. */
  base?: string;
}

/**
 * Stub loader for T-003: reads piece overlays only.
 * T-005 replaces this with the snapshot merge described in ADR 0001.
 */
export function piecesOverlayStubLoader(
  options: PiecesOverlayStubLoaderOptions = {},
): Loader {
  const base = options.base ?? './src/content/pieces';

  return {
    name: 'pieces-overlay-stub',
    load: async ({ store, parseData, renderMarkdown, generateDigest, logger, config }) => {
      store.clear();

      const directory = path.resolve(fileURLToPath(config.root), base);
      let filenames: string[] = [];

      try {
        filenames = (await readdir(directory))
          .filter((name) => name.endsWith('.md'))
          .sort();
      } catch (error) {
        if (isNotFoundError(error)) {
          logger.info(`No overlay directory at ${base}; pieces collection is empty.`);
          return;
        }
        throw error;
      }

      for (const filename of filenames) {
        const absolutePath = path.join(directory, filename);
        const filePath = path.relative(fileURLToPath(config.root), absolutePath);
        const raw = await readFile(absolutePath, 'utf8');
        const { data } = parseOverlayMarkdown(raw, filename);
        const id = filename.replace(/\.md$/, '');

        const parsed = await parseData({
          id,
          data,
          filePath,
        });

        store.set({
          id,
          data: parsed,
          body: raw,
          filePath,
          digest: generateDigest(raw),
          rendered: await renderMarkdown(raw, { fileURL: pathToFileURL(absolutePath) }),
        });
      }
    },
  };
}

function parseOverlayMarkdown(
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

function isNotFoundError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'ENOENT'
  );
}
