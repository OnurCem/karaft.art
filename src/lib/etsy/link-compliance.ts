import { parse, type HTMLElement } from 'node-html-parser';
import { KARAFT_ETSY_HOST } from './share-save';
import {
  APPROVED_CONTACT_EMAIL,
  ETSY_TRADEMARK_NOTICE,
} from '../site';

export const ETSY_LINK_HOST = KARAFT_ETSY_HOST;

export const LINK_SHORTENER_HOSTS = [
  'bit.ly',
  'bitly.com',
  't.co',
  'tinyurl.com',
  'tiny.cc',
  'goo.gl',
  'ow.ly',
  'is.gd',
  'buff.ly',
  'rebrand.ly',
  'cutt.ly',
  'shorturl.at',
  'rb.gy',
  'lnkd.in',
  'etsy.me',
  'trib.al',
  'soo.gd',
  's.id',
  'v.gd',
  'qr.ae',
  'adf.ly',
  'bc.vc',
  'tiny.pl',
] as const;

export const REDIRECT_CONFIG_FILENAMES = [
  '_redirects',
  'vercel.json',
  'wrangler.toml',
  'wrangler.json',
  'wrangler.jsonc',
  'netlify.toml',
  'static.json',
  'firebase.json',
  'routes.json',
  '_routes.json',
] as const;

const SHOP_PATHS = new Set(['', '/']);
const LISTING_PATH_PATTERN = /^\/listing\/\d+(?:\/[A-Za-z0-9._~-]+)?\/?$/;
const ETSY_URL_PATTERN =
  /(?:https?:)?\/\/(?:[^\s"'<>\\]*\.)?etsy\.com(?::\d+)?(?:\/[^\s"'<>\\]*)?/gi;
const ABSOLUTE_URL_PATTERN = /(?:https?:)?\/\/[^\s"'<>\\]+/gi;
const LOCATION_CHANGE_PATTERN =
  /(?:\b(?:window|document|self|top|parent)\s*\.\s*)?location(?:\s*\.\s*href)?\s*=|\blocation\s*\.\s*(?:assign|replace)\s*\(|\b(?:window|document|self|top|parent)\s*\.\s*location\s*\.\s*(?:assign|replace)\s*\(/i;
const WINDOW_OPEN_PATTERN = /\bwindow\s*\.\s*open\s*\(|\bopen\s*\(\s*['"]https?:/i;
const QR_HINT_PATTERN = /(?:^|[^a-z])qr(?:[-_]?code)?(?:[^a-z]|$)/i;

export interface ComplianceIssue {
  rule: string;
  detail: string;
}

export interface HtmlScanInput {
  html: string;
  page?: string;
  css?: string;
  scripts?: readonly string[];
}

export interface RedirectScanInput {
  filename: string;
  contents: string;
}

function pagePrefix(page: string | undefined): string {
  return page ? `${page}: ` : '';
}

function issue(rule: string, detail: string, page?: string): ComplianceIssue {
  return { rule, detail: `${pagePrefix(page)}${detail}` };
}

function decodeHtml(value: string): string {
  return value
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');
}

function hostnameOf(value: string): string | null {
  try {
    const url = new URL(value, 'https://karaft.art');
    return url.hostname.toLowerCase();
  } catch {
    return null;
  }
}

export function isEtsyHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === 'etsy.com' || host.endsWith('.etsy.com');
}

export function isShortenerHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return LINK_SHORTENER_HOSTS.some(
    (shortener) => host === shortener || host.endsWith(`.${shortener}`),
  );
}

function looksLikeEtsyUrl(value: string): boolean {
  const decoded = decodeHtml(value).trim();
  if (ETSY_URL_PATTERN.test(decoded)) {
    ETSY_URL_PATTERN.lastIndex = 0;
    return true;
  }
  ETSY_URL_PATTERN.lastIndex = 0;
  const host = hostnameOf(decoded);
  return host !== null && isEtsyHost(host);
}

/**
 * Production Etsy hrefs: https on karaftart.etsy.com, shop or listing path,
 * with no query, fragment, userinfo or port.
 */
export function isAllowedEtsyHref(href: string): boolean {
  if (href !== href.trim() || href.length === 0) {
    return false;
  }
  if (/[?#]/.test(href)) {
    return false;
  }
  if (/^https:\/\/[^/]*:/i.test(href) || href.includes('@')) {
    return false;
  }

  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return false;
  }

  if (url.protocol !== 'https:') {
    return false;
  }
  if (url.hostname !== ETSY_LINK_HOST) {
    return false;
  }
  if (url.username !== '' || url.password !== '' || url.port !== '') {
    return false;
  }
  if (url.search !== '' || url.hash !== '') {
    return false;
  }

  return SHOP_PATHS.has(url.pathname) || LISTING_PATH_PATTERN.test(url.pathname);
}

function allowedMailtoHref(): string | null {
  const email = APPROVED_CONTACT_EMAIL.trim();
  if (email.length === 0) {
    return null;
  }
  return `mailto:${email}`;
}

export function isAllowedMailtoHref(href: string): boolean {
  const allowed = allowedMailtoHref();
  if (!allowed) {
    return false;
  }
  const decoded = decodeHtml(href).trim();
  const address = decoded.slice('mailto:'.length).split('?')[0] ?? '';
  return decoded.toLowerCase().startsWith('mailto:') && address === APPROVED_CONTACT_EMAIL;
}

function extractUrls(value: string): string[] {
  const decoded = decodeHtml(value);
  return decoded.match(ABSOLUTE_URL_PATTERN) ?? [];
}

function extractEtsyUrls(value: string): string[] {
  const decoded = decodeHtml(value);
  const matches = decoded.match(ETSY_URL_PATTERN) ?? [];
  ETSY_URL_PATTERN.lastIndex = 0;
  return matches.map((match) => match.replace(/[),.;]+$/, ''));
}

function isJsonLdScript(node: HTMLElement): boolean {
  return (node.getAttribute('type') ?? '').toLowerCase() === 'application/ld+json';
}

function isOfferObject(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const type = (value as { '@type'?: unknown })['@type'];
  if (type === 'Offer') {
    return true;
  }
  return Array.isArray(type) && type.includes('Offer');
}

function scanJsonLdValue(
  value: unknown,
  page: string | undefined,
  issues: ComplianceIssue[],
  parentIsOffer: boolean,
  key: string | null,
): void {
  if (typeof value === 'string') {
    for (const url of extractEtsyUrls(value)) {
      const allowedOfferUrl = parentIsOffer && key === 'url' && isAllowedEtsyHref(url);
      if (!allowedOfferUrl) {
        issues.push(
          issue(
            'etsy-url-outside-anchor',
            `JSON-LD ${key ?? 'value'} contains Etsy URL ${url}`,
            page,
          ),
        );
      } else if (!isAllowedEtsyHref(value) && value !== url) {
        issues.push(
          issue(
            'etsy-href',
            `JSON-LD offer url is not a plain Share & Save href: ${value}`,
            page,
          ),
        );
      }
    }
    if (parentIsOffer && key === 'url' && looksLikeEtsyUrl(value) && !isAllowedEtsyHref(value)) {
      issues.push(
        issue(
          'etsy-href',
          `JSON-LD offer url is not a plain Share & Save href: ${value}`,
          page,
        ),
      );
    }
    return;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      scanJsonLdValue(item, page, issues, parentIsOffer, key);
    }
    return;
  }

  if (value && typeof value === 'object') {
    const offer = isOfferObject(value);
    for (const [childKey, childValue] of Object.entries(value)) {
      scanJsonLdValue(childValue, page, issues, offer, childKey);
    }
  }
}

function scanJsonLdScripts(
  root: HTMLElement,
  page: string | undefined,
  issues: ComplianceIssue[],
): void {
  for (const script of root.querySelectorAll('script')) {
    if (!isJsonLdScript(script)) {
      continue;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(script.innerHTML);
    } catch {
      issues.push(issue('json-ld', 'JSON-LD script is not valid JSON', page));
      continue;
    }
    scanJsonLdValue(parsed, page, issues, false, null);
  }
}

function attributeValues(node: HTMLElement): Array<{ name: string; value: string }> {
  return Object.entries(node.attributes).map(([name, value]) => ({
    name: name.toLowerCase(),
    value,
  }));
}

function scanAnchorHrefs(
  root: HTMLElement,
  page: string | undefined,
  issues: ComplianceIssue[],
): Set<string> {
  const allowedAnchorHrefs = new Set<string>();

  for (const anchor of root.querySelectorAll('a')) {
    if (anchor.closest('svg')) {
      continue;
    }
    const href = anchor.getAttribute('href');
    if (href === undefined) {
      continue;
    }
    const decoded = decodeHtml(href);
    if (decoded.toLowerCase().startsWith('mailto:')) {
      if (!isAllowedMailtoHref(decoded)) {
        issues.push(
          issue(
            'mailto',
            `mailto is not the approved contact address: ${decoded}`,
            page,
          ),
        );
      }
      continue;
    }
    if (!looksLikeEtsyUrl(decoded) && !decoded.toLowerCase().includes('etsy.com')) {
      continue;
    }
    if (!isAllowedEtsyHref(decoded)) {
      issues.push(
        issue(
          'etsy-href',
          `<a href> is not a plain https Share & Save URL: ${decoded}`,
          page,
        ),
      );
      continue;
    }
    allowedAnchorHrefs.add(decoded);
  }

  return allowedAnchorHrefs;
}

function scanNonAnchorEtsyAttributes(
  root: HTMLElement,
  page: string | undefined,
  issues: ComplianceIssue[],
): void {
  const watched = new Set([
    'href',
    'xlink:href',
    'src',
    'srcset',
    'action',
    'poster',
    'data',
    'cite',
    'content',
    'style',
  ]);

  for (const node of root.querySelectorAll('*')) {
    const tag = node.tagName.toLowerCase();
    for (const { name, value } of attributeValues(node)) {
      const decoded = decodeHtml(value);
      const etsyUrls = extractEtsyUrls(decoded);
      const mentionsEtsy =
        etsyUrls.length > 0 || decoded.toLowerCase().includes('etsy.com');
      if (!mentionsEtsy) {
        continue;
      }

      if (tag === 'a' && name === 'href' && !node.closest('svg')) {
        continue;
      }

      if (tag === 'script' && name === 'type') {
        continue;
      }

      if (watched.has(name) || name.startsWith('data-') || tag === 'link' || tag === 'area' || tag === 'form') {
        issues.push(
          issue(
            'etsy-url-outside-anchor',
            `Etsy URL in <${tag} ${name}>: ${decoded}`,
            page,
          ),
        );
      }
    }
  }
}

function scanSrcsetAndStyles(
  root: HTMLElement,
  page: string | undefined,
  issues: ComplianceIssue[],
): void {
  for (const node of root.querySelectorAll('[srcset]')) {
    const srcset = node.getAttribute('srcset') ?? '';
    for (const candidate of srcset.split(',')) {
      const url = candidate.trim().split(/\s+/)[0] ?? '';
      if (looksLikeEtsyUrl(url)) {
        issues.push(
          issue('etsy-url-outside-anchor', `Etsy URL in srcset: ${url}`, page),
        );
      }
    }
  }

  for (const node of root.querySelectorAll('[style]')) {
    const style = node.getAttribute('style') ?? '';
    for (const url of extractEtsyUrls(style)) {
      issues.push(
        issue('etsy-url-outside-anchor', `Etsy URL in inline style: ${url}`, page),
      );
    }
  }

  for (const style of root.querySelectorAll('style')) {
    for (const url of extractEtsyUrls(style.innerHTML)) {
      issues.push(
        issue('etsy-url-outside-anchor', `Etsy URL in <style>: ${url}`, page),
      );
    }
  }
}

function scanMetaRefresh(
  root: HTMLElement,
  page: string | undefined,
  issues: ComplianceIssue[],
): void {
  for (const meta of root.querySelectorAll('meta')) {
    const equiv = (meta.getAttribute('http-equiv') ?? '').toLowerCase();
    if (equiv === 'refresh') {
      issues.push(
        issue(
          'meta-refresh',
          `meta refresh is not allowed: ${meta.getAttribute('content') ?? ''}`,
          page,
        ),
      );
    }
  }
}

function scanScriptSource(
  source: string,
  page: string | undefined,
  issues: ComplianceIssue[],
  label: string,
): void {
  if (LOCATION_CHANGE_PATTERN.test(source)) {
    issues.push(
      issue('script-location', `${label} changes location`, page),
    );
  }
  LOCATION_CHANGE_PATTERN.lastIndex = 0;

  if (WINDOW_OPEN_PATTERN.test(source) && /etsy\.com/i.test(source)) {
    issues.push(
      issue('script-location', `${label} opens an Etsy URL with window.open`, page),
    );
  }
  WINDOW_OPEN_PATTERN.lastIndex = 0;

  for (const url of extractEtsyUrls(source)) {
    issues.push(
      issue(
        'etsy-url-outside-anchor',
        `${label} contains Etsy URL ${url}`,
        page,
      ),
    );
  }

  for (const url of extractUrls(source)) {
    const host = hostnameOf(url);
    if (host && isShortenerHost(host)) {
      issues.push(issue('shortener', `${label} uses shortener ${url}`, page));
    }
  }
}

function scanScripts(
  root: HTMLElement,
  extraScripts: readonly string[] | undefined,
  page: string | undefined,
  issues: ComplianceIssue[],
): void {
  for (const script of root.querySelectorAll('script')) {
    if (isJsonLdScript(script)) {
      continue;
    }
    scanScriptSource(script.innerHTML, page, issues, '<script>');
    const src = script.getAttribute('src');
    if (src && looksLikeEtsyUrl(src)) {
      issues.push(
        issue('etsy-url-outside-anchor', `Etsy URL in script src: ${src}`, page),
      );
    }
  }

  for (const [index, source] of (extraScripts ?? []).entries()) {
    scanScriptSource(source, page, issues, `linked script ${index + 1}`);
  }
}

function scanShorteners(
  html: string,
  page: string | undefined,
  issues: ComplianceIssue[],
): void {
  for (const url of extractUrls(html)) {
    const host = hostnameOf(url);
    if (host && isShortenerHost(host)) {
      issues.push(issue('shortener', `link-shortener host in ${url}`, page));
    }
  }
}

function nodeHintText(node: HTMLElement): string {
  return [
    node.getAttribute('src') ?? '',
    node.getAttribute('alt') ?? '',
    node.getAttribute('class') ?? '',
    node.getAttribute('id') ?? '',
    node.getAttribute('title') ?? '',
    node.getAttribute('aria-label') ?? '',
  ].join(' ');
}

function isOffsiteHref(href: string): boolean {
  const decoded = decodeHtml(href).trim();
  if (decoded.startsWith('/') || decoded.startsWith('#') || decoded.startsWith('?')) {
    return false;
  }
  if (!/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(decoded)) {
    return false;
  }
  try {
    const url = new URL(decoded, 'https://karaft.art');
    return url.hostname !== 'karaft.art' && url.hostname !== 'www.karaft.art';
  } catch {
    return true;
  }
}

function scanQrCodes(
  root: HTMLElement,
  page: string | undefined,
  issues: ComplianceIssue[],
): void {
  const candidates = [
    ...root.querySelectorAll('img'),
    ...root.querySelectorAll('svg'),
    ...root.querySelectorAll('image'),
    ...root.querySelectorAll('picture'),
  ];

  for (const node of candidates) {
    if (!QR_HINT_PATTERN.test(nodeHintText(node))) {
      continue;
    }

    const src = node.getAttribute('src') ?? node.getAttribute('href') ?? '';
    if (src && isOffsiteHref(src)) {
      issues.push(
        issue('qr-code', `QR code image loads from off-site ${src}`, page),
      );
    }

    const wrappingLink = node.closest('a');
    const href = wrappingLink?.getAttribute('href') ?? '';
    if (href && isOffsiteHref(href)) {
      issues.push(
        issue('qr-code', `QR code image links off-site to ${href}`, page),
      );
    }
  }
}

function scanCssText(
  css: string,
  page: string | undefined,
  issues: ComplianceIssue[],
): void {
  for (const url of extractEtsyUrls(css)) {
    issues.push(issue('etsy-url-outside-anchor', `Etsy URL in CSS: ${url}`, page));
  }
  for (const url of extractUrls(css)) {
    const host = hostnameOf(url);
    if (host && isShortenerHost(host)) {
      issues.push(issue('shortener', `shortener in CSS: ${url}`, page));
    }
  }
}

function scanFooter(
  root: HTMLElement,
  css: string,
  page: string | undefined,
  issues: ComplianceIssue[],
): void {
  const footer = root.querySelector('footer');
  if (!footer) {
    issues.push(issue('footer-notice', 'page is missing a footer', page));
    return;
  }

  const notice = footer.querySelector('[data-etsy-trademark-notice]');
  if (!notice || notice.tagName.toLowerCase() !== 'p') {
    issues.push(
      issue(
        'footer-notice',
        'footer is missing the trademark notice paragraph',
        page,
      ),
    );
  } else {
    if (notice.text.trim() !== ETSY_TRADEMARK_NOTICE) {
      issues.push(
        issue(
          'footer-notice',
          'footer trademark notice does not match the required sentence',
          page,
        ),
      );
    }
    if (notice.hasAttribute('hidden') || notice.getAttribute('aria-hidden') === 'true') {
      issues.push(issue('footer-notice', 'footer trademark notice is hidden', page));
    }
  }

  const terms = footer.querySelector('a[href="/terms/"]');
  const privacy = footer.querySelector('a[href="/privacy/"]');
  if (!terms) {
    issues.push(issue('footer-legal', 'footer is missing a link to /terms/', page));
  }
  if (!privacy) {
    issues.push(
      issue('footer-legal', 'footer is missing a link to /privacy/', page),
    );
  }

  const cssText = css.toLowerCase();
  if (!cssText.includes('--color-text')) {
    issues.push(
      issue('footer-notice', 'notice styles must use --color-text', page),
    );
  }
  if (!cssText.includes('--color-surface')) {
    issues.push(
      issue('footer-notice', 'notice styles must use --color-surface', page),
    );
  }
  if (
    !/\.site-footer(?:\[data-astro-cid-[^\]]+\])?\{[^}]*background-color:\s*var\(--color-surface\)/.test(
      css,
    ) &&
    !/background-color:\s*var\(--color-surface\)/.test(css)
  ) {
    issues.push(
      issue(
        'footer-notice',
        'footer background must use --color-surface',
        page,
      ),
    );
  }
  if (
    !/\.site-footer__notice(?:\[data-astro-cid-[^\]]+\])?\{[^}]*color:\s*var\(--color-text\)/.test(
      css,
    ) &&
    !/color:\s*var\(--color-text\)/.test(css)
  ) {
    issues.push(
      issue('footer-notice', 'notice colour must use --color-text', page),
    );
  }
  if (
    !/\.site-footer__notice(?:\[data-astro-cid-[^\]]+\])?\{[^}]*font-size:\s*16px/.test(
      css,
    ) &&
    !/font-size:\s*16px/.test(css)
  ) {
    issues.push(issue('footer-notice', 'notice must be 16px', page));
  }
}

function scanRawEtsyUrls(
  html: string,
  allowedAnchorHrefs: Set<string>,
  allowedOfferUrls: Set<string>,
  page: string | undefined,
  issues: ComplianceIssue[],
): void {
  const seen = new Set(
    issues
      .filter((item) => item.rule === 'etsy-url-outside-anchor' || item.rule === 'etsy-href')
      .map((item) => item.detail),
  );

  for (const url of extractEtsyUrls(html)) {
    if (allowedAnchorHrefs.has(url) || allowedOfferUrls.has(url)) {
      continue;
    }
    const detail = `${pagePrefix(page)}Etsy URL appears outside a plain <a href>: ${url}`;
    if ([...seen].some((item) => item.includes(url))) {
      continue;
    }
    issues.push({
      rule: 'etsy-url-outside-anchor',
      detail,
    });
  }
}

function collectAllowedOfferUrls(html: string): Set<string> {
  const allowed = new Set<string>();
  const root = parse(html);
  for (const script of root.querySelectorAll('script')) {
    if (!isJsonLdScript(script)) {
      continue;
    }
    try {
      const parsed: unknown = JSON.parse(script.innerHTML);
      collectOfferUrls(parsed, allowed);
    } catch {
      // Invalid JSON-LD is reported separately.
    }
  }
  return allowed;
}

function collectOfferUrls(value: unknown, allowed: Set<string>): void {
  if (Array.isArray(value)) {
    for (const item of value) {
      collectOfferUrls(item, allowed);
    }
    return;
  }
  if (!value || typeof value !== 'object') {
    return;
  }
  if (isOfferObject(value)) {
    const url = (value as { url?: unknown }).url;
    if (typeof url === 'string' && isAllowedEtsyHref(url)) {
      allowed.add(url);
    }
  }
  for (const child of Object.values(value)) {
    collectOfferUrls(child, allowed);
  }
}

export function scanHtmlForEtsyCompliance(input: HtmlScanInput): ComplianceIssue[] {
  const issues: ComplianceIssue[] = [];
  const page = input.page;
  const root = parse(input.html);
  const css = `${input.css ?? ''}\n${input.html}`;

  const allowedAnchorHrefs = scanAnchorHrefs(root, page, issues);
  scanNonAnchorEtsyAttributes(root, page, issues);
  scanSrcsetAndStyles(root, page, issues);
  scanJsonLdScripts(root, page, issues);
  scanMetaRefresh(root, page, issues);
  scanScripts(root, input.scripts, page, issues);
  scanShorteners(input.html, page, issues);
  scanQrCodes(root, page, issues);
  scanFooter(root, css, page, issues);
  if (input.css) {
    scanCssText(input.css, page, issues);
  }
  scanRawEtsyUrls(
    input.html,
    allowedAnchorHrefs,
    collectAllowedOfferUrls(input.html),
    page,
    issues,
  );

  for (const anchor of root.querySelectorAll('a[href^="mailto:"], a[href^="MAILTO:"]')) {
    const href = anchor.getAttribute('href') ?? '';
    if (!isAllowedMailtoHref(href)) {
      const already = issues.some(
        (item) => item.rule === 'mailto' && item.detail.includes(href),
      );
      if (!already) {
        issues.push(
          issue('mailto', `mailto is not the approved contact address: ${href}`, page),
        );
      }
    }
  }

  return issues;
}

function destinationLooksExternal(destination: string): boolean {
  const trimmed = destination.trim().replace(/^['"]|['"]$/g, '');
  if (trimmed.length === 0) {
    return false;
  }
  if (/^(?:https?:)?\/\//i.test(trimmed)) {
    return true;
  }
  const host = hostnameOf(trimmed);
  return Boolean(host && host !== 'karaft.art' && host !== 'www.karaft.art' && trimmed.includes('://'));
}

function scanRedirectDestination(
  destination: string,
  filename: string,
  issues: ComplianceIssue[],
): void {
  const trimmed = destination.trim();
  if (looksLikeEtsyUrl(trimmed) || /etsy\.com/i.test(trimmed)) {
    issues.push(
      issue(
        'hosting-redirect',
        `${filename} redirects to Etsy: ${trimmed}`,
      ),
    );
    return;
  }
  if (destinationLooksExternal(trimmed)) {
    issues.push(
      issue(
        'hosting-redirect',
        `${filename} redirects to an external host: ${trimmed}`,
      ),
    );
  }
  const host = hostnameOf(trimmed);
  if (host && isShortenerHost(host)) {
    issues.push(issue('shortener', `${filename} redirects through ${trimmed}`));
  }
}

function scanRedirectsFile(contents: string, filename: string, issues: ComplianceIssue[]): void {
  for (const rawLine of contents.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (line.length === 0) {
      continue;
    }
    const parts = line.split(/\s+/);
    const destination = parts[1];
    if (destination) {
      scanRedirectDestination(destination, filename, issues);
    }
  }
}

function scanJsonRedirects(contents: string, filename: string, issues: ComplianceIssue[]): void {
  let parsed: unknown;
  try {
    parsed = JSON.parse(contents);
  } catch {
    if (/etsy\.com/i.test(contents) || /https?:\/\//i.test(contents)) {
      issues.push(
        issue(
          'hosting-redirect',
          `${filename} could not be parsed and mentions an absolute URL`,
        ),
      );
    }
    return;
  }

  const visit = (value: unknown, key: string | null): void => {
    if (typeof value === 'string') {
      if (
        key &&
        /^(?:destination|to|target|redirect|url|location)$/i.test(key)
      ) {
        scanRedirectDestination(value, filename, issues);
      } else if (looksLikeEtsyUrl(value) || destinationLooksExternal(value)) {
        scanRedirectDestination(value, filename, issues);
      }
      return;
    }
    if (Array.isArray(value)) {
      for (const item of value) {
        visit(item, key);
      }
      return;
    }
    if (value && typeof value === 'object') {
      for (const [childKey, childValue] of Object.entries(value)) {
        visit(childValue, childKey);
      }
    }
  };

  visit(parsed, null);
}

function scanTomlRedirects(contents: string, filename: string, issues: ComplianceIssue[]): void {
  for (const rawLine of contents.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    const match = line.match(
      /^(?:to|destination|redirect|url)\s*=\s*["']([^"']+)["']/i,
    );
    if (match?.[1]) {
      scanRedirectDestination(match[1], filename, issues);
    } else if (/etsy\.com/i.test(line) && /redirect/i.test(contents)) {
      scanRedirectDestination(line, filename, issues);
    }
  }
}

export function scanRedirectConfig(input: RedirectScanInput): ComplianceIssue[] {
  const issues: ComplianceIssue[] = [];
  const filename = input.filename.replaceAll('\\', '/');
  const base = filename.split('/').pop() ?? filename;
  const contents = input.contents;

  if (base === '_redirects') {
    scanRedirectsFile(contents, filename, issues);
    return issues;
  }
  if (base.endsWith('.json') || base.endsWith('.jsonc')) {
    const withoutComments = contents.replace(/^\s*\/\/.*$/gm, '');
    scanJsonRedirects(withoutComments, filename, issues);
    return issues;
  }
  scanTomlRedirects(contents, filename, issues);
  if (/etsy\.com/i.test(contents)) {
    issues.push(
      issue('hosting-redirect', `${filename} mentions an Etsy host`),
    );
  }
  return issues;
}

export function formatComplianceIssues(issues: readonly ComplianceIssue[]): string[] {
  return issues.map((item) => `${item.rule}: ${item.detail}`);
}
