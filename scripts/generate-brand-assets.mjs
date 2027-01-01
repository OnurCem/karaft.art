#!/usr/bin/env node
/**
 * Copy the production Karaft Art brand assets into `public/`.
 *
 * Sources live in `brand/` (logo SVGs, favicon set, manifest icons, default
 * OG PNG). The T-023 generator cannot rasterize the default OG image with
 * the project fonts (Baskerville and Avenir Next are not installed here),
 * so the Designer-supplied `brand/og-default.png` is published as-is.
 */
import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const brandDir = join(repoRoot, 'brand');
const publicDir = join(repoRoot, 'public');

/** @type {readonly [string, string][]} */
const PUBLIC_COPIES = [
  ['favicon.svg', 'favicon.svg'],
  ['favicon-16.png', 'favicon-16.png'],
  ['favicon-32.png', 'favicon-32.png'],
  ['favicon-48.png', 'favicon-48.png'],
  ['favicon.ico', 'favicon.ico'],
  ['apple-touch-icon-180.png', 'apple-touch-icon.png'],
  ['icon-192.png', 'icon-192.png'],
  ['icon-512.png', 'icon-512.png'],
  ['og-default.png', 'og-default.png'],
];

/** Inline UI logos live under src/ so isolated production builds can resolve them. */
const SRC_LOGO_COPIES = [
  'karaft-logo-charcoal.svg',
  'karaft-logo-white.svg',
];

async function main() {
  await mkdir(publicDir, { recursive: true });
  await mkdir(join(repoRoot, 'src/assets/brand'), { recursive: true });

  for (const [sourceName, publicName] of PUBLIC_COPIES) {
    await copyFile(join(brandDir, sourceName), join(publicDir, publicName));
  }

  for (const logoName of SRC_LOGO_COPIES) {
    await copyFile(
      join(brandDir, logoName),
      join(repoRoot, 'src/assets/brand', logoName),
    );
  }

  const manifest = {
    name: 'Karaft Art',
    short_name: 'Karaft Art',
    description: 'Handmade ceramics from Karaft Art in Izmir, Turkey.',
    start_url: '/',
    display: 'browser',
    background_color: '#FAF8F5',
    theme_color: '#FAF8F5',
    icons: [
      {
        src: '/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
    ],
  };
  await writeFile(
    join(publicDir, 'site.webmanifest'),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );

  const robots = [
    'User-agent: *',
    'Allow: /',
    '',
    'Sitemap: https://karaft.art/sitemap-index.xml',
    '',
  ].join('\n');
  await writeFile(join(publicDir, 'robots.txt'), robots);
}

await main();
