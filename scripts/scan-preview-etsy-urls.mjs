#!/usr/bin/env node
/**
 * Fail a preview bundle if any etsy.com, etsystatic.com or etsy.me host appears.
 * Used by the GitHub Pages workflow after `npm run build:preview`.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const HOST_PATTERN =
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

function collectFiles(directory) {
  const files = [];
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

function findHosts(text) {
  const matches = text.match(HOST_PATTERN) ?? [];
  HOST_PATTERN.lastIndex = 0;
  return matches.map((match) => match.trim());
}

function scan(distDir) {
  const hits = [];
  for (const filePath of collectFiles(distDir)) {
    const extension = path.extname(filePath).toLowerCase();
    if (!TEXT_EXTENSIONS.has(extension) && path.basename(filePath) !== 'robots.txt') {
      continue;
    }
    if (!statSync(filePath).isFile()) {
      continue;
    }
    const text = readFileSync(filePath, 'utf8');
    for (const match of findHosts(text)) {
      hits.push(`${path.relative(distDir, filePath)}: ${match}`);
    }
  }
  return hits;
}

const distDir = path.resolve(process.argv[2] ?? 'dist');
const hits = scan(distDir);
if (hits.length > 0) {
  console.error('Preview bundle contains Etsy URLs:');
  for (const hit of hits) {
    console.error(`- ${hit}`);
  }
  process.exit(1);
}

console.log(`Preview bundle scan passed for ${distDir}`);
