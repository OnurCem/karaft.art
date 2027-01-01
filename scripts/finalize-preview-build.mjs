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
      )
      .replace(
        /Links from this site to (?:karaftart\.etsy\.com|the Karaft Art Etsy shop) are Etsy Share (?:&amp;|&) Save links; if you buy after following one, Etsy may refund part of its transaction fees to Karaft Art\./gi,
        'This preview has no links to Etsy or Share &amp; Save.',
      )
      .replace(
        /Catalog details such as titles, photos, prices, and availability come from the Karaft Art Etsy shop through Etsy(?:'|’|&#39;|&apos;|&#8217;|&#x2019;)s API; check the listing on Etsy for current information before you buy\./gi,
        'Catalog details such as titles, photos, prices, and availability on this preview are synthetic sample data.',
      )
      .replace(
        /Etsy records visits that arrive through this site(?:'|’|&#39;|&apos;|&#8217;|&#x2019;)s Share (?:&amp;|&) Save links\./gi,
        'This preview has no Share &amp; Save links.',
      )
      .replace(
        /Hosting provider: \[HOSTING PROVIDER PENDING\]\./gi,
        'Hosting provider for this preview: GitHub Pages.',
      )
      .replace(
        /in the Karaft Art shop at (?:\[https:\/\/karaftart\.etsy\.com\]\(https:\/\/karaftart\.etsy\.com\)|the Karaft Art Etsy shop)/gi,
        'in the Karaft Art Etsy shop',
      );
    if (rewritten !== html) {
      writeFileSync(filePath, rewritten);
    }
  }
}

rewriteLegalHtml(distDir);
console.log(`Finalized preview build in ${distDir}`);
