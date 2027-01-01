#!/usr/bin/env node
/**
 * Finish a KARAFT_PREVIEW build: crawlable robots.txt, no sitemap,
 * GitHub Pages `.nojekyll`, and preview webmanifest paths.
 */
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const distDir = path.resolve(process.argv[2] ?? 'dist');
const previewBase = '/karaft.art';

if (!existsSync(distDir)) {
  console.error(`Preview output directory is missing: ${distDir}`);
  process.exit(1);
}

writeFileSync(path.join(distDir, 'robots.txt'), 'User-agent: *\nAllow: /\n');
writeFileSync(path.join(distDir, '.nojekyll'), '');

for (const name of readdirSync(distDir)) {
  if (name === 'sitemap-index.xml' || /^sitemap-\d+\.xml$/.test(name)) {
    rmSync(path.join(distDir, name));
  }
}

const manifestPath = path.join(distDir, 'site.webmanifest');
if (existsSync(manifestPath)) {
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  manifest.start_url = `${previewBase}/`;
  if (Array.isArray(manifest.icons)) {
    manifest.icons = manifest.icons.map((icon) => {
      if (typeof icon?.src === 'string' && icon.src.startsWith('/')) {
        return { ...icon, src: `${previewBase}${icon.src}` };
      }
      return icon;
    });
  }
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
}

function rewriteLegalHtml(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const filePath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      rewriteLegalHtml(filePath);
      continue;
    }
    if (!entry.name.endsWith('.html')) {
      continue;
    }
    const html = readFileSync(filePath, 'utf8');
    const rewritten = html
      .replace(
        /<a\b[^>]*href=["'][^"']*(?:etsy\.com|etsystatic\.com|etsy\.me)[^"']*["'][^>]*>[\s\S]*?<\/a>/gi,
        'the Karaft Art Etsy shop',
      )
      .replace(
        /(?:https?:)?\/\/(?:[^\s"'<>\\)]*\.)?(?:etsy\.com|etsystatic\.com|etsy\.me)(?::\d+)?(?:\/[^\s"'<>\\)]*)?/gi,
        'the Karaft Art Etsy shop',
      )
      .replace(
        /\b(?:[a-z0-9-]+\.)*(?:etsy\.com|etsystatic\.com|etsy\.me)\b/gi,
        'the Karaft Art Etsy shop',
      );
    if (rewritten !== html) {
      writeFileSync(filePath, rewritten);
    }
  }
}

rewriteLegalHtml(distDir);
console.log(`Finalized preview build in ${distDir}`);
