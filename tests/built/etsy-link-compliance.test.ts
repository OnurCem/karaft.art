import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'node-html-parser';
import { describe, expect, it } from 'vitest';
import {
  formatComplianceIssues,
  isHostingRedirectScanPath,
  scanHtmlForEtsyCompliance,
  scanRedirectConfig,
  wranglerMainEntry,
} from '../../src/lib/etsy/link-compliance';
import { APPROVED_CONTACT_EMAIL } from '../../src/lib/site';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../..');
const distDir = join(repoRoot, 'dist');

const SKIP_DIRECTORIES = new Set(['.git', 'node_modules', '.astro', 'coverage']);

function collectFiles(directory: string, predicate: (name: string) => boolean): string[] {
  if (!existsSync(directory)) {
    return [];
  }

  const files: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRECTORIES.has(entry.name)) {
        continue;
      }
      files.push(...collectFiles(path, predicate));
      continue;
    }
    if (predicate(entry.name)) {
      files.push(path);
    }
  }
  return files.sort();
}

function collectHtmlFiles(directory: string): string[] {
  return collectFiles(directory, (name) => name.endsWith('.html'));
}

function collectCss(directory: string): string {
  return collectFiles(directory, (name) => name.endsWith('.css'))
    .map((file) => readFileSync(file, 'utf8'))
    .join('\n');
}

function localAssetPath(pageFile: string, assetHref: string): string | null {
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(assetHref)) {
    return null;
  }
  if (assetHref.startsWith('/')) {
    return join(distDir, assetHref.slice(1));
  }
  return join(dirname(pageFile), assetHref);
}

function linkedScripts(pageFile: string, html: string): string[] {
  const root = parse(html);
  const sources: string[] = [];
  for (const script of root.querySelectorAll('script[src]')) {
    const src = script.getAttribute('src') ?? '';
    const path = localAssetPath(pageFile, src);
    if (path && existsSync(path)) {
      sources.push(readFileSync(path, 'utf8'));
    }
  }
  return sources;
}

function findRedirectConfigs(): string[] {
  const roots = [repoRoot, join(repoRoot, 'public'), distDir];
  const found: string[] = [];

  for (const root of roots) {
    if (!existsSync(root)) {
      continue;
    }
    for (const file of collectFiles(root, () => true)) {
      const relativePath = relative(root, file).replaceAll('\\', '/');
      if (isHostingRedirectScanPath(relativePath) || isHostingRedirectScanPath(relative(repoRoot, file))) {
        found.push(file);
      }
    }
  }

  for (const wranglerName of ['wrangler.toml', 'wrangler.json', 'wrangler.jsonc']) {
    const wranglerPath = join(repoRoot, wranglerName);
    if (!existsSync(wranglerPath)) {
      continue;
    }
    const main = wranglerMainEntry(readFileSync(wranglerPath, 'utf8'));
    if (!main) {
      continue;
    }
    const mainPath = join(repoRoot, main);
    if (existsSync(mainPath)) {
      found.push(mainPath);
    }
  }

  return [...new Set(found)].sort();
}

describe('built Etsy link compliance', () => {
  it('derives the mailto allowlist from the single contact constant', () => {
    expect(typeof APPROVED_CONTACT_EMAIL).toBe('string');
    expect(APPROVED_CONTACT_EMAIL.includes('?')).toBe(false);
  });

  it('scans every built page for Etsy links, redirects, and the footer notice', () => {
    expect(existsSync(distDir), 'dist/ is missing; run npm run build').toBe(true);
    expect(existsSync(join(distDir, '404.html'))).toBe(true);
    expect(existsSync(join(distDir, 'terms/index.html'))).toBe(true);
    expect(existsSync(join(distDir, 'privacy/index.html'))).toBe(true);
    const pages = collectHtmlFiles(distDir);
    expect(pages.length).toBeGreaterThan(0);

    const css = collectCss(distDir);
    const failures: string[] = [];

    for (const pageFile of pages) {
      const html = readFileSync(pageFile, 'utf8');
      const issues = scanHtmlForEtsyCompliance({
        html,
        page: relative(distDir, pageFile),
        css,
        scripts: linkedScripts(pageFile, html),
      });
      failures.push(...formatComplianceIssues(issues));
    }

    expect(failures).toEqual([]);
  });

  it('rejects hosting redirects to Etsy or any external host', () => {
    const failures: string[] = [];
    for (const file of findRedirectConfigs()) {
      failures.push(
        ...formatComplianceIssues(
          scanRedirectConfig({
            filename: relative(repoRoot, file),
            contents: readFileSync(file, 'utf8'),
          }),
        ),
      );
    }
    expect(failures).toEqual([]);
  });
});
