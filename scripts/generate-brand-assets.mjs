#!/usr/bin/env node
/**
 * Rasterize the interim Karaft Art SVG sources into the public icon set
 * and the default 1200×630 Open Graph image.
 *
 * Swap `brand/favicon.svg` and `brand/og-default.svg` when the final mark
 * arrives, then rerun `npm run generate:brand`.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const brandDir = join(repoRoot, 'brand');
const publicDir = join(repoRoot, 'public');

const FAVICON_SVG = join(brandDir, 'favicon.svg');
const OG_SVG = join(brandDir, 'og-default.svg');

/**
 * Pack PNG buffers into a Vista-style ICO (PNG payload per size).
 * @param {{ size: number, png: Buffer }[]} images
 */
function encodeIco(images) {
  const count = images.length;
  const headerSize = 6 + count * 16;
  let offset = headerSize;
  const entries = images.map((image) => {
    const entry = {
      size: image.size,
      bytes: image.png.length,
      offset,
    };
    offset += image.png.length;
    return entry;
  });

  const buffer = Buffer.alloc(offset);
  buffer.writeUInt16LE(0, 0);
  buffer.writeUInt16LE(1, 2);
  buffer.writeUInt16LE(count, 4);

  entries.forEach((entry, index) => {
    const start = 6 + index * 16;
    buffer.writeUInt8(entry.size >= 256 ? 0 : entry.size, start);
    buffer.writeUInt8(entry.size >= 256 ? 0 : entry.size, start + 1);
    buffer.writeUInt8(0, start + 2);
    buffer.writeUInt8(0, start + 3);
    buffer.writeUInt16LE(1, start + 4);
    buffer.writeUInt16LE(32, start + 6);
    buffer.writeUInt32LE(entry.bytes, start + 8);
    buffer.writeUInt32LE(entry.offset, start + 12);
  });

  let cursor = headerSize;
  for (const image of images) {
    image.png.copy(buffer, cursor);
    cursor += image.png.length;
  }

  return buffer;
}

/**
 * @param {string} svgPath
 * @param {number} size
 */
async function rasterizeSquare(svgPath, size) {
  return sharp(svgPath, { density: Math.max(72, Math.round((size / 32) * 72)) })
    .resize(size, size, { fit: 'fill' })
    .png()
    .toBuffer();
}

async function main() {
  await mkdir(publicDir, { recursive: true });

  const faviconSvg = await readFile(FAVICON_SVG);
  await writeFile(join(publicDir, 'favicon.svg'), faviconSvg);

  const png16 = await rasterizeSquare(FAVICON_SVG, 16);
  const png32 = await rasterizeSquare(FAVICON_SVG, 32);
  const png180 = await rasterizeSquare(FAVICON_SVG, 180);
  const png192 = await rasterizeSquare(FAVICON_SVG, 192);
  const png512 = await rasterizeSquare(FAVICON_SVG, 512);

  await writeFile(join(publicDir, 'favicon-32.png'), png32);
  await writeFile(join(publicDir, 'apple-touch-icon.png'), png180);
  await writeFile(join(publicDir, 'icon-192.png'), png192);
  await writeFile(join(publicDir, 'icon-512.png'), png512);
  await writeFile(
    join(publicDir, 'favicon.ico'),
    encodeIco([
      { size: 16, png: png16 },
      { size: 32, png: png32 },
    ]),
  );

  const ogPng = await sharp(OG_SVG, { density: 72 })
    .resize(1200, 630, { fit: 'fill' })
    .png()
    .toBuffer();
  await writeFile(join(publicDir, 'og-default.png'), ogPng);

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
