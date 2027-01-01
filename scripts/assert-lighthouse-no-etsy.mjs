import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPORT_DIRS = ['.lighthouseci', 'lighthouse-reports'];
const ETSY_HOST_PATTERN = /(?:^|\.)(?:etsy\.com|etsystatic\.com)$/i;

function collectJsonFiles(directory) {
  let entries;
  try {
    entries = readdirSync(directory, { withFileTypes: true });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
      return [];
    }
    throw error;
  }

  const files = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectJsonFiles(path));
      continue;
    }
    if (entry.name.endsWith('.json') && entry.name !== 'manifest.json') {
      files.push(path);
    }
  }
  return files;
}

function hostnameOf(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}

function isEtsyHostedUrl(url) {
  return ETSY_HOST_PATTERN.test(hostnameOf(url));
}

function networkUrls(report) {
  const items = report?.audits?.['network-requests']?.details?.items;
  if (!Array.isArray(items)) {
    return [];
  }
  return items
    .map((item) => (typeof item?.url === 'string' ? item.url : ''))
    .filter(Boolean);
}

const reportFiles = REPORT_DIRS.flatMap((directory) => collectJsonFiles(directory));
if (reportFiles.length === 0) {
  console.error('No Lighthouse JSON reports found in .lighthouseci or lighthouse-reports.');
  process.exit(1);
}

const failures = [];
for (const file of reportFiles) {
  const report = JSON.parse(readFileSync(file, 'utf8'));
  if (!report?.lighthouseVersion || !report?.audits) {
    continue;
  }

  const requested = [
    report.finalDisplayedUrl,
    report.finalUrl,
    report.requestedUrl,
    ...networkUrls(report),
  ].filter((url) => typeof url === 'string' && url.length > 0);

  for (const url of requested) {
    if (isEtsyHostedUrl(url)) {
      failures.push(`${file}: requested ${url}`);
    }
  }
}

if (failures.length > 0) {
  console.error('Lighthouse requested an Etsy-hosted URL:');
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  process.exit(1);
}

console.log(
  `Checked ${reportFiles.length} Lighthouse JSON files; no etsy.com or etsystatic.com requests.`,
);
