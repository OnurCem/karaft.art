import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPORT_DIRS = ['.lighthouseci', 'lighthouse-reports'];
const ETSY_HOST_PATTERN = /(?:^|\.)(?:etsy\.com|etsystatic\.com)$/i;
const EXPECTED_PATHS = ['/', '/mugs/', '/pieces/speckled-latte-mug/'];
const EXPECTED_RUNS_PER_URL = 3;
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);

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

function networkRequestItems(report) {
  const items = report?.audits?.['network-requests']?.details?.items;
  return Array.isArray(items) ? items : null;
}

function networkUrls(report) {
  const items = networkRequestItems(report);
  if (!items) {
    return [];
  }
  return items
    .map((item) => (typeof item?.url === 'string' ? item.url : ''))
    .filter(Boolean);
}

function isLighthouseReport(report) {
  return Boolean(report?.lighthouseVersion && report?.audits);
}

function reportPathname(report) {
  const candidates = [report.requestedUrl, report.finalUrl, report.finalDisplayedUrl];
  for (const candidate of candidates) {
    if (typeof candidate !== 'string' || candidate.length === 0) {
      continue;
    }
    try {
      const parsed = new URL(candidate);
      if (!LOCAL_HOSTS.has(parsed.hostname)) {
        continue;
      }
      return parsed.pathname === '' ? '/' : parsed.pathname;
    } catch {
      continue;
    }
  }
  return null;
}

const failures = [];
let scannedReports = 0;
let directoriesWithReports = 0;

for (const directory of REPORT_DIRS) {
  const reportFiles = collectJsonFiles(directory);
  const counts = new Map(EXPECTED_PATHS.map((pathname) => [pathname, 0]));
  let directoryReports = 0;

  for (const file of reportFiles) {
    const report = JSON.parse(readFileSync(file, 'utf8'));
    if (!isLighthouseReport(report)) {
      continue;
    }

    directoryReports += 1;
    scannedReports += 1;

    const items = networkRequestItems(report);
    if (!items || items.length === 0) {
      failures.push(`${file}: missing network-request data`);
    }

    const pathname = reportPathname(report);
    if (!pathname || !EXPECTED_PATHS.includes(pathname)) {
      failures.push(`${file}: unexpected Lighthouse URL`);
    } else {
      counts.set(pathname, (counts.get(pathname) ?? 0) + 1);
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

  if (directoryReports === 0) {
    continue;
  }

  directoriesWithReports += 1;
  for (const pathname of EXPECTED_PATHS) {
    const count = counts.get(pathname) ?? 0;
    if (count < EXPECTED_RUNS_PER_URL) {
      failures.push(
        `${directory}: expected ${EXPECTED_RUNS_PER_URL} Lighthouse reports for ${pathname}, found ${count}`,
      );
    }
  }
  if (directoryReports < EXPECTED_PATHS.length * EXPECTED_RUNS_PER_URL) {
    failures.push(
      `${directory}: expected ${EXPECTED_PATHS.length * EXPECTED_RUNS_PER_URL} Lighthouse reports, found ${directoryReports}`,
    );
  }
}

if (directoriesWithReports === 0) {
  console.error('No Lighthouse JSON reports found in .lighthouseci or lighthouse-reports.');
  process.exit(1);
}

if (failures.length > 0) {
  console.error('Lighthouse Etsy request scan failed:');
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  process.exit(1);
}

console.log(
  `Checked ${scannedReports} Lighthouse reports; no etsy.com or etsystatic.com requests.`,
);
