import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

/**
 * Hosts that must not appear anywhere in a public preview bundle.
 * Reuses the same Etsy host family as the production link-compliance scanner.
 */
export const PREVIEW_FORBIDDEN_HOST_PATTERN =
  /(?:^|[^a-z0-9-])(?:[a-z0-9-]+\.)*(?:etsy\.com|etsystatic\.com|etsy\.me)(?![a-z0-9-])/gi;

const TEXT_EXTENSIONS = new Set([
  '.html',
  '.htm',
  '.css',
  '.js',
  '.mjs',
  '.cjs',
  '.json',
  '.xml',
  '.txt',
  '.svg',
  '.map',
  '.webmanifest',
]);

export interface PreviewEtsyUrlHit {
  file: string;
  match: string;
}

function collectFiles(directory: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const filePath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectFiles(filePath));
      continue;
    }
    files.push(filePath);
  }
  return files.sort();
}

export function findPreviewForbiddenEtsyUrls(text: string): string[] {
  const matches = text.match(PREVIEW_FORBIDDEN_HOST_PATTERN) ?? [];
  PREVIEW_FORBIDDEN_HOST_PATTERN.lastIndex = 0;
  return matches.map((match) =>
    match.replace(/^[^a-z0-9]+/i, '').trim(),
  );
}

export function scanPreviewBundleForEtsyUrls(
  distDir: string,
): PreviewEtsyUrlHit[] {
  const hits: PreviewEtsyUrlHit[] = [];
  for (const filePath of collectFiles(distDir)) {
    const extension = path.extname(filePath).toLowerCase();
    if (!TEXT_EXTENSIONS.has(extension) && path.basename(filePath) !== 'robots.txt') {
      continue;
    }
    if (!statSync(filePath).isFile()) {
      continue;
    }
    const text = readFileSync(filePath, 'utf8');
    for (const match of findPreviewForbiddenEtsyUrls(text)) {
      hits.push({
        file: path.relative(distDir, filePath),
        match,
      });
    }
  }
  return hits;
}

export function formatPreviewEtsyUrlHits(
  hits: readonly PreviewEtsyUrlHit[],
): string {
  return hits
    .map((hit) => `${hit.file}: ${hit.match}`)
    .join('\n');
}
