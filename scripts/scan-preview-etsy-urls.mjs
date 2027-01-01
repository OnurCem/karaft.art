#!/usr/bin/env node
/**
 * Fail a preview bundle if any etsy.com, etsystatic.com or etsy.me host appears.
 * Used by the GitHub Pages workflow after `npm run build:preview`.
 */
import path from 'node:path';
import {
  formatPreviewEtsyUrlHits,
  scanPreviewBundleForEtsyUrls,
} from './preview-url-scan.mjs';

const distDir = path.resolve(process.argv[2] ?? 'dist');
const hits = scanPreviewBundleForEtsyUrls(distDir);
if (hits.length > 0) {
  console.error('Preview bundle contains Etsy URLs:');
  console.error(formatPreviewEtsyUrlHits(hits));
  process.exit(1);
}

console.log(`Preview bundle scan passed for ${distDir}`);
