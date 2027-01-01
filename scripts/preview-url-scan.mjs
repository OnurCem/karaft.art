/**
 * Shared preview-bundle scanner. Decodes percent-encoding, HTML entities
 * and JS escapes before matching Etsy hosts, and scans every file type.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

export const HOST_PATTERN =
  /(?:^|[^a-z0-9-])(?:[a-z0-9-]+\.)*(?:etsy\.com|etsystatic\.com|etsy\.me)(?![a-z0-9-])/gi;

const NAMED_ENTITIES = {
  amp: '&',
  apos: "'",
  colon: ':',
  gt: '>',
  lt: '<',
  nbsp: ' ',
  period: '.',
  quot: '"',
  sol: '/',
};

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

function decodeHtmlEntities(value) {
  return value
    .replace(/&#x([0-9a-fA-F]+);?/gi, (match, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    })
    .replace(/&#([0-9]+);?/g, (match, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    })
    .replace(/&([a-zA-Z][a-zA-Z0-9]+);/g, (match, name) => {
      const decoded = NAMED_ENTITIES[name.toLowerCase()];
      return decoded ?? match;
    })
    .replace(/&#39;/gi, "'");
}

function decodeJsEscapes(value) {
  return value
    .replace(/\\u\{([0-9a-fA-F]+)\}/gi, (match, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    })
    .replace(/\\u([0-9a-fA-F]{4})/gi, (match, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCharCode(code) : match;
    })
    .replace(/\\x([0-9a-fA-F]{2})/gi, (match, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCharCode(code) : match;
    })
    .replace(/\\\//g, '/');
}

function decodePercentEncoding(value) {
  return value.replace(/(?:%[0-9a-fA-F]{2})+/g, (sequence) => {
    try {
      return decodeURIComponent(sequence);
    } catch {
      return sequence;
    }
  });
}

export function decodePreviewScanText(text) {
  let current = text;
  for (let pass = 0; pass < 4; pass += 1) {
    const next = decodePercentEncoding(
      decodeHtmlEntities(decodeJsEscapes(current)),
    );
    if (next === current) {
      return current;
    }
    current = next;
  }
  return current;
}

function hostsIn(text) {
  const matches = text.match(HOST_PATTERN) ?? [];
  HOST_PATTERN.lastIndex = 0;
  return matches.map((match) => match.replace(/^[^a-z0-9]+/i, '').trim());
}

export function findPreviewForbiddenEtsyUrls(text) {
  const found = new Set();
  for (const candidate of [text, decodePreviewScanText(text)]) {
    for (const match of hostsIn(candidate)) {
      found.add(match);
    }
  }
  return [...found];
}

export function scanPreviewBundleForEtsyUrls(distDir) {
  const hits = [];
  for (const filePath of collectFiles(distDir)) {
    if (!statSync(filePath).isFile()) {
      continue;
    }
    const text = readFileSync(filePath).toString('latin1');
    for (const match of findPreviewForbiddenEtsyUrls(text)) {
      hits.push({
        file: path.relative(distDir, filePath),
        match,
      });
    }
  }
  return hits;
}

export function formatPreviewEtsyUrlHits(hits) {
  return hits.map((hit) => `${hit.file}: ${hit.match}`).join('\n');
}
