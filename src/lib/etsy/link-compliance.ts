import { parse, type HTMLElement } from 'node-html-parser';
import {
  isKaraftCanonicalListingUrl,
  KARAFT_ETSY_HOST,
} from './share-save';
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
  'short.io',
  'dub.sh',
] as const;

export const REDIRECT_CONFIG_FILENAMES = [
  '_redirects',
  '_headers',
  'vercel.json',
  'wrangler.toml',
  'wrangler.json',
  'wrangler.jsonc',
  'netlify.toml',
  'static.json',
  'firebase.json',
  'routes.json',
  '_routes.json',
  'astro.config.mjs',
  'astro.config.ts',
  'astro.config.js',
  '_worker.js',
  '_worker.cjs',
  'worker.js',
  'worker.ts',
  'worker.cjs',
] as const;

const SHOP_HREFS = new Set([
  `https://${KARAFT_ETSY_HOST}`,
  `https://${KARAFT_ETSY_HOST}/`,
]);
const ETSY_URL_PATTERN =
  /(?:https?:)?\/\/(?:[^\s"'<>\\]*\.)?etsy\.com(?::\d+)?(?:\/[^\s"'<>\\]*)?/gi;
const ABSOLUTE_URL_PATTERN = /(?:https?:)?\/\/[^\s"'<>\\]+/gi;
const LOCATION_CHANGE_PATTERN =
  /(?:\b(?:window|document|self|top|parent)\s*\.\s*)?location(?:\s*\.\s*href|\s*\[\s*['"]href['"]\s*\])?\s*=|\blocation\s*(?:\.\s*(?:assign|replace)|\[\s*['"](?:assign|replace)['"]\s*\])\s*\(|\b(?:window|document|self|top|parent)\s*\.\s*location\s*(?:\.\s*(?:assign|replace)|\[\s*['"](?:assign|replace)['"]\s*\])\s*\(/i;
const LOCATION_ALIAS_PATTERN =
  /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:(?:window|document|self|top|parent)\s*\.\s*)?location\b/gi;
const WINDOW_OPEN_PATTERN = /\bwindow\s*\.\s*open\s*\(|\bopen\s*\(\s*['"]https?:/i;
const QR_HINT_PATTERN = /(?:^|[^a-z])qr(?:[-_]?code)?(?:[^a-z]|$)/i;
const SITE_HOSTS = new Set(['karaft.art', 'www.karaft.art']);

/**
 * Extra Organization sameAs URLs besides the shop root.
 * Empty: only https://karaftart.etsy.com (optional trailing slash) is allowed.
 */
export const ORGANIZATION_SAME_AS_ALLOWLIST: readonly string[] = [];

const ORGANIZATION_TYPE_NAMES = new Set([
  'Organization',
  'OnlineStore',
  'Store',
  'LocalBusiness',
  'Corporation',
]);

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
 * Production Etsy hrefs: the shop root, or the T-027b canonical listing URL
 * `https://karaftart.etsy.com/listing/<id>/<slug>` with a required slug,
 * lowercase scheme and host, and no trailing slash, encoding or extra segments.
 */
export function isAllowedEtsyHref(href: string): boolean {
  if (href !== href.trim() || href.length === 0) {
    return false;
  }
  return SHOP_HREFS.has(href) || isKaraftCanonicalListingUrl(href);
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
  return decoded === allowed;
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

function jsonLdTypeNames(value: unknown): string[] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return [];
  }
  const type = (value as { '@type'?: unknown })['@type'];
  if (typeof type === 'string') {
    return [type];
  }
  if (Array.isArray(type)) {
    return type.filter((item): item is string => typeof item === 'string');
  }
  return [];
}

function isUntypedObject(value: unknown): value is Record<string, unknown> {
  return Boolean(
    value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      jsonLdTypeNames(value).length === 0,
  );
}

function isOfferObject(value: unknown, key: string | null = null): boolean {
  if (jsonLdTypeNames(value).some((type) => type === 'Offer' || type.endsWith('Offer'))) {
    return true;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const record = value as Record<string, unknown>;
  if ('lowPrice' in record || 'highPrice' in record || 'offerCount' in record) {
    return true;
  }
  return key === 'offers' && isUntypedObject(value) && 'url' in record;
}

function isOrganizationObject(value: unknown): boolean {
  return jsonLdTypeNames(value).some((type) => ORGANIZATION_TYPE_NAMES.has(type));
}

function isAllowedOrganizationSameAs(url: string): boolean {
  return SHOP_HREFS.has(url) || ORGANIZATION_SAME_AS_ALLOWLIST.includes(url);
}

function isAllowedJsonLdEtsyUrl(
  parentKind: 'offer' | 'organization' | null,
  key: string | null,
  url: string,
): boolean {
  if (!isAllowedEtsyHref(url)) {
    return false;
  }
  if (parentKind === 'offer' && key === 'url') {
    return true;
  }
  return (
    parentKind === 'organization' &&
    key === 'sameAs' &&
    isAllowedOrganizationSameAs(url)
  );
}

function scanJsonLdValue(
  value: unknown,
  page: string | undefined,
  issues: ComplianceIssue[],
  parentKind: 'offer' | 'organization' | null,
  key: string | null,
): void {
  if (typeof value === 'string') {
    if (parentKind === 'offer' && key === 'url' && !isAllowedEtsyHref(value)) {
      issues.push(
        issue(
          'etsy-href',
          `JSON-LD offer url must be a plain Share & Save href: ${value}`,
          page,
        ),
      );
    }
    if (
      parentKind === 'organization' &&
      key === 'sameAs' &&
      !isAllowedOrganizationSameAs(value)
    ) {
      issues.push(
        issue(
          'json-ld',
          `JSON-LD Organization sameAs must be the shop URL or the allowlist: ${value}`,
          page,
        ),
      );
    }
    for (const url of extractEtsyUrls(value)) {
      if (!isAllowedJsonLdEtsyUrl(parentKind, key, url) || !isAllowedEtsyHref(value)) {
        issues.push(
          issue(
            'etsy-url-outside-anchor',
            `JSON-LD ${key ?? 'value'} contains Etsy URL ${url}`,
            page,
          ),
        );
      }
    }
    return;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      scanJsonLdValue(item, page, issues, parentKind, key);
    }
    return;
  }

  if (value && typeof value === 'object') {
    const nextKind = isOfferObject(value, key)
      ? 'offer'
      : isOrganizationObject(value)
        ? 'organization'
        : null;
    for (const [childKey, childValue] of Object.entries(value)) {
      scanJsonLdValue(childValue, page, issues, nextKind, childKey);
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
    scanJsonLdValue(parsed, page, issues, null, null);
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

function scriptChangesLocation(source: string): boolean {
  if (LOCATION_CHANGE_PATTERN.test(source)) {
    LOCATION_CHANGE_PATTERN.lastIndex = 0;
    return true;
  }
  LOCATION_CHANGE_PATTERN.lastIndex = 0;

  LOCATION_ALIAS_PATTERN.lastIndex = 0;
  for (const match of source.matchAll(LOCATION_ALIAS_PATTERN)) {
    const alias = match[1];
    if (!alias) {
      continue;
    }
    const aliasPattern = new RegExp(
      `\\b${alias}\\s*(?:\\.\\s*href|\\[\\s*['"]href['"]\\s*\\])\\s*=|\\b${alias}\\s*(?:\\.\\s*(?:assign|replace)|\\[\\s*['"](?:assign|replace)['"]\\s*\\])\\s*\\(|\\b${alias}\\s*=`,
      'i',
    );
    if (aliasPattern.test(source)) {
      return true;
    }
  }
  LOCATION_ALIAS_PATTERN.lastIndex = 0;
  return false;
}

function scanScriptSource(
  source: string,
  page: string | undefined,
  issues: ComplianceIssue[],
  label: string,
): void {
  if (scriptChangesLocation(source)) {
    issues.push(
      issue('script-location', `${label} changes location`, page),
    );
  }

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

function stripBrowserUrlNoise(value: string): string {
  return decodeHtml(value)
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim();
}

function normalizeFormDestination(value: string): string {
  return decodeHtml(value)
    .replace(/[\u0000-\u001F\u007F\s]/g, '')
    .replace(/\\/g, '/');
}

function isOffsiteDestination(value: string): boolean {
  const decoded = value.trim();
  if (decoded.length === 0 || decoded.startsWith('#') || decoded.startsWith('?')) {
    return false;
  }
  if (decoded.startsWith('/') && !decoded.startsWith('//')) {
    return false;
  }
  if (!/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(decoded)) {
    return false;
  }
  try {
    const url = new URL(decoded, 'https://karaft.art');
    return !SITE_HOSTS.has(url.hostname.toLowerCase());
  } catch {
    return true;
  }
}

function scanDangerousAttributes(
  root: HTMLElement,
  page: string | undefined,
  issues: ComplianceIssue[],
): void {
  for (const node of root.querySelectorAll('*')) {
    const tag = node.tagName.toLowerCase();
    for (const { name, value } of attributeValues(node)) {
      const decoded = decodeHtml(value).trim();
      const browserUrl = stripBrowserUrlNoise(value);
      if (name.startsWith('on')) {
        issues.push(
          issue('script-location', `<${tag} ${name}> inline handler is not allowed`, page),
        );
      }
      if (name === 'ping') {
        issues.push(issue('ping', `<${tag} ping> is not allowed: ${decoded}`, page));
      }
      if (/^javascript:/i.test(browserUrl)) {
        issues.push(
          issue(
            'script-location',
            `<${tag} ${name}> uses a javascript: URL`,
            page,
          ),
        );
      }
      if (
        (tag === 'form' && name === 'action') ||
        name === 'formaction'
      ) {
        const formDestination = normalizeFormDestination(value);
        if (
          isOffsiteDestination(formDestination) ||
          looksLikeEtsyUrl(formDestination)
        ) {
          issues.push(
            issue(
              'form-action',
              `<${tag} ${name}> posts off-site: ${formDestination}`,
              page,
            ),
          );
        }
      }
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

interface CssRule {
  selector: string;
  body: string;
}

function extractCssRules(css: string): CssRule[] {
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules: CssRule[] = [];
  let index = 0;

  while (index < stripped.length) {
    const open = stripped.indexOf('{', index);
    if (open === -1) {
      break;
    }
    const selector = stripped.slice(index, open).trim();
    let depth = 1;
    let cursor = open + 1;
    while (cursor < stripped.length && depth > 0) {
      const char = stripped[cursor];
      if (char === '{') {
        depth += 1;
      } else if (char === '}') {
        depth -= 1;
      }
      cursor += 1;
    }
    const body = stripped.slice(open + 1, cursor - 1);
    if (selector.startsWith('@')) {
      rules.push(...extractCssRules(body));
    } else if (selector.length > 0) {
      rules.push({ selector, body });
    }
    index = cursor;
  }

  return rules;
}

function selectorTargetsClass(selector: string, className: string): boolean {
  const classPattern = new RegExp(`\\.${className}(?![A-Za-z0-9_-])`);
  return selector.split(',').some((part) => classPattern.test(part));
}

function selectorTargetsId(selector: string, id: string): boolean {
  const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const idPattern = new RegExp(`#${escaped}(?![A-Za-z0-9_-])`);
  return selector.split(',').some((part) => idPattern.test(part));
}

function selectorTargetsNotice(
  selector: string,
  noticeId?: string | null,
): boolean {
  return (
    selectorTargetsClass(selector, 'site-footer__notice') ||
    selector
      .split(',')
      .some((part) => /\[data-etsy-trademark-notice(?:\s*=[^\]]+)?\]/.test(part)) ||
    Boolean(noticeId && selectorTargetsId(selector, noticeId))
  );
}

function cssRuleBodies(css: string, className: string): string[] {
  return extractCssRules(css)
    .filter((rule) => selectorTargetsClass(rule.selector, className))
    .map((rule) => rule.body);
}

function noticeCssRuleBodies(css: string, noticeId?: string | null): string[] {
  return extractCssRules(css)
    .filter((rule) => selectorTargetsNotice(rule.selector, noticeId))
    .map((rule) => rule.body);
}

function declarationValue(rule: string, property: string): string | null {
  const match = rule.match(new RegExp(`(?:^|;)\\s*${property}\\s*:\\s*([^;]+)`, 'i'));
  return match?.[1]?.trim() ?? null;
}

function styleHides(style: string): boolean {
  const normalized = style.toLowerCase();
  if (/(?:^|;)\s*display\s*:\s*none\b/.test(normalized)) {
    return true;
  }
  if (/(?:^|;)\s*visibility\s*:\s*hidden\b/.test(normalized)) {
    return true;
  }
  if (/(?:^|;)\s*content-visibility\s*:\s*hidden\b/.test(normalized)) {
    return true;
  }
  const opacity = declarationValue(normalized, 'opacity');
  if (opacity !== null && Number(opacity) < 1) {
    return true;
  }
  return false;
}

function parentElement(node: HTMLElement): HTMLElement | null {
  const parent = node.parentNode;
  if (
    parent instanceof Object &&
    'tagName' in parent &&
    typeof (parent as HTMLElement).tagName === 'string'
  ) {
    return parent as HTMLElement;
  }
  return null;
}

function nodeIsConcealed(node: HTMLElement): boolean {
  if (node.hasAttribute('hidden') || node.hasAttribute('inert')) {
    return true;
  }
  if ((node.getAttribute('aria-hidden') ?? '').toLowerCase() === 'true') {
    return true;
  }
  return styleHides(node.getAttribute('style') ?? '');
}

function noticeIsInSummaryOf(
  notice: HTMLElement,
  details: HTMLElement,
): boolean {
  let current: HTMLElement | null = notice;
  while (current && current !== details) {
    if (
      current.tagName?.toLowerCase() === 'summary' &&
      parentElement(current) === details
    ) {
      return true;
    }
    current = parentElement(current);
  }
  return false;
}

function noticeOrAncestorConcealed(notice: HTMLElement): boolean {
  let current: HTMLElement | null = notice;
  while (current) {
    if (nodeIsConcealed(current)) {
      return true;
    }
    if (
      current.tagName?.toLowerCase() === 'details' &&
      !current.hasAttribute('open') &&
      !noticeIsInSummaryOf(notice, current)
    ) {
      return true;
    }
    current = parentElement(current);
  }
  return false;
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
    if (noticeOrAncestorConcealed(notice)) {
      issues.push(
        issue(
          'footer-notice',
          'footer trademark notice is hidden or overridden',
          page,
        ),
      );
    }
    const inlineStyle = notice.getAttribute('style') ?? '';
    const inlineSize = declarationValue(inlineStyle, 'font-size');
    if (inlineSize && inlineSize !== '16px') {
      issues.push(issue('footer-notice', 'notice inline font-size must be 16px', page));
    }
    const inlineColor = declarationValue(inlineStyle, 'color');
    if (inlineColor && inlineColor !== 'var(--color-text)') {
      issues.push(
        issue('footer-notice', 'notice inline colour must use --color-text', page),
      );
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

  const footerRules = cssRuleBodies(css, 'site-footer');
  const noticeRules = noticeCssRuleBodies(css, notice?.getAttribute('id'));
  if (footerRules.length === 0) {
    issues.push(
      issue('footer-notice', 'missing .site-footer rule for --color-surface', page),
    );
  }
  if (noticeRules.length === 0) {
    issues.push(
      issue('footer-notice', 'missing .site-footer__notice rule', page),
    );
  }

  const footerBackgrounds = footerRules
    .map(
      (rule) =>
        declarationValue(rule, 'background-color') ?? declarationValue(rule, 'background'),
    )
    .filter((value): value is string => value !== null);
  if (
    footerBackgrounds.length === 0 ||
    footerBackgrounds.some((value) => value !== 'var(--color-surface)')
  ) {
    issues.push(
      issue(
        'footer-notice',
        'footer background must use --color-surface',
        page,
      ),
    );
  }
  if (footerRules.some((rule) => styleHides(rule))) {
    issues.push(issue('footer-notice', 'footer rule hides content', page));
  }

  const noticeSizes = noticeRules
    .map((rule) => declarationValue(rule, 'font-size'))
    .filter((value): value is string => value !== null);
  const noticeColors = noticeRules
    .map((rule) => declarationValue(rule, 'color'))
    .filter((value): value is string => value !== null);
  if (noticeSizes.length === 0 || noticeSizes.some((value) => value !== '16px')) {
    issues.push(issue('footer-notice', 'notice must be 16px', page));
  }
  if (
    noticeColors.length === 0 ||
    noticeColors.some((value) => value !== 'var(--color-text)')
  ) {
    issues.push(
      issue('footer-notice', 'notice colour must use --color-text', page),
    );
  }
  if (noticeRules.some((rule) => styleHides(rule))) {
    issues.push(issue('footer-notice', 'notice rule hides or shrinks the text', page));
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

function collectAllowedJsonLdEtsyUrls(html: string): Set<string> {
  const allowed = new Set<string>();
  const root = parse(html);
  for (const script of root.querySelectorAll('script')) {
    if (!isJsonLdScript(script)) {
      continue;
    }
    try {
      const parsed: unknown = JSON.parse(script.innerHTML);
      collectAllowedJsonLdUrls(parsed, allowed);
    } catch {
      // Invalid JSON-LD is reported separately.
    }
  }
  return allowed;
}

function collectAllowedJsonLdUrls(value: unknown, allowed: Set<string>): void {
  if (Array.isArray(value)) {
    for (const item of value) {
      collectAllowedJsonLdUrls(item, allowed);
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
  if (isUntypedObject(value) && typeof value.url === 'string' && isAllowedEtsyHref(value.url)) {
    allowed.add(value.url);
  }
  if (isOrganizationObject(value)) {
    const sameAs = (value as { sameAs?: unknown }).sameAs;
    const urls = Array.isArray(sameAs) ? sameAs : [sameAs];
    for (const url of urls) {
      if (typeof url === 'string' && isAllowedOrganizationSameAs(url)) {
        allowed.add(url);
      }
    }
  }
  for (const child of Object.values(value)) {
    collectAllowedJsonLdUrls(child, allowed);
  }
}

function pageCss(root: HTMLElement, css: string | undefined): string {
  const inline = root
    .querySelectorAll('style')
    .map((style) => style.innerHTML)
    .join('\n');
  return `${css ?? ''}\n${inline}`;
}

export function scanHtmlForEtsyCompliance(input: HtmlScanInput): ComplianceIssue[] {
  const issues: ComplianceIssue[] = [];
  const page = input.page;
  const root = parse(input.html);
  const css = pageCss(root, input.css);

  const allowedAnchorHrefs = scanAnchorHrefs(root, page, issues);
  scanNonAnchorEtsyAttributes(root, page, issues);
  scanDangerousAttributes(root, page, issues);
  scanSrcsetAndStyles(root, page, issues);
  scanJsonLdScripts(root, page, issues);
  scanMetaRefresh(root, page, issues);
  scanScripts(root, input.scripts, page, issues);
  scanShorteners(input.html, page, issues);
  scanQrCodes(root, page, issues);
  scanFooter(root, css, page, issues);
  scanCssText(css, page, issues);
  scanRawEtsyUrls(
    input.html,
    allowedAnchorHrefs,
    collectAllowedJsonLdEtsyUrls(input.html),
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

function isSameOriginRelativePath(value: string): boolean {
  const destination = value.trim();
  return (
    destination.startsWith('/') &&
    !destination.startsWith('//') &&
    !destination.startsWith('/\\')
  );
}

function parseJsStringLiteral(source: string): string | null {
  const trimmed = source.trim();
  const match = trimmed.match(/^(['"])([^'"]*)\1$/);
  return match?.[2] ?? null;
}

function rejectDynamicOrExternalRedirect(
  filename: string,
  kind: string,
  rawDestination: string,
  issues: ComplianceIssue[],
): void {
  const literal = parseJsStringLiteral(rawDestination);
  if (literal !== null && isSameOriginRelativePath(literal)) {
    return;
  }
  issues.push(
    issue(
      'hosting-redirect',
      `${filename} ${kind} destination is not a same-origin relative path literal: ${rawDestination.trim()}`,
    ),
  );
}

function scanWorkerRedirectSource(
  contents: string,
  filename: string,
  issues: ComplianceIssue[],
): void {
  for (const match of contents.matchAll(
    /(?:Response\s*\.\s*)?redirect\s*\(\s*([^,\)]+)/gi,
  )) {
    if (match[1]) {
      rejectDynamicOrExternalRedirect(
        filename,
        'Response.redirect',
        match[1],
        issues,
      );
    }
  }

  for (const match of contents.matchAll(
    /(?:^|[^A-Za-z])(?:Location|['"]Location['"])\s*[:=]\s*([^,}\]\n]+)/gi,
  )) {
    if (match[1]) {
      rejectDynamicOrExternalRedirect(filename, 'Location', match[1], issues);
    }
  }
  for (const match of contents.matchAll(
    /\.\s*(?:set|append)\s*\(\s*(['"`])Location\1\s*,\s*([^,\)]+)/gi,
  )) {
    if (match[2]) {
      rejectDynamicOrExternalRedirect(filename, 'Location', match[2], issues);
    }
  }
  for (const match of contents.matchAll(
    /\[\s*(['"`])(?:set|append)\1\s*\]\s*\(\s*(['"`])Location\2\s*,\s*([^,\)]+)/gi,
  )) {
    if (match[3]) {
      rejectDynamicOrExternalRedirect(filename, 'Location', match[3], issues);
    }
  }
  for (const match of contents.matchAll(
    /\[\s*(['"`])Location\1\s*\]\s*=\s*([^,;}\n]+)/gi,
  )) {
    if (match[2]) {
      rejectDynamicOrExternalRedirect(filename, 'Location', match[2], issues);
    }
  }
  if (/\{\s*(?:[^{}]*?,\s*)?Location\s*(?:,\s*[^{}]*?)?\}/.test(contents)) {
    rejectDynamicOrExternalRedirect(filename, 'Location', 'Location', issues);
  }
  for (const match of contents.matchAll(
    /\[\s*(['"`])Location\1\s*,\s*([^\]\n]+)\]/gi,
  )) {
    if (match[2]) {
      rejectDynamicOrExternalRedirect(filename, 'Location', match[2], issues);
    }
  }

  if (
    /(?:^|[^A-Za-z])(?:Refresh|['"]Refresh['"])\s*[:=]/i.test(contents) ||
    /\.\s*(?:set|append)\s*\(\s*(['"`])Refresh\1/i.test(contents) ||
    /\[\s*(['"`])Refresh\1\s*,/i.test(contents)
  ) {
    issues.push(
      issue('hosting-redirect', `${filename} sets a Refresh header`),
    );
  }

  if (/etsy\.com/i.test(contents) && /redirect/i.test(contents)) {
    issues.push(issue('hosting-redirect', `${filename} redirects to an Etsy host`));
  }
}

export function wranglerMainEntry(contents: string): string | null {
  const toml = contents.match(/^\s*main\s*=\s*["']([^"']+)["']/m);
  if (toml?.[1]) {
    return toml[1];
  }
  const json = contents.match(/"main"\s*:\s*["']([^"']+)["']/);
  return json?.[1] ?? null;
}

export function isHostingRedirectScanPath(relativePath: string): boolean {
  const normalized = relativePath.replaceAll('\\', '/');
  const base = normalized.split('/').pop() ?? normalized;
  if ((REDIRECT_CONFIG_FILENAMES as readonly string[]).includes(base)) {
    return true;
  }
  if (
    normalized === 'worker' ||
    normalized.startsWith('worker/') ||
    normalized.includes('/worker/') ||
    normalized === 'functions' ||
    normalized.startsWith('functions/') ||
    normalized.includes('/functions/')
  ) {
    return /\.(?:js|ts|mjs|cjs)$/.test(base);
  }
  return /^src\/worker[^/]*\.(?:js|ts|mjs|cjs)$/.test(normalized);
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
  if (base === '_headers') {
    for (const rawLine of contents.split(/\r?\n/)) {
      const line = rawLine.replace(/#.*$/, '').trim();
      const refresh = line.match(/^refresh\s*:\s*(.+)$/i);
      if (refresh) {
        issues.push(
          issue(
            'hosting-redirect',
            `${filename} sets a Refresh header: ${refresh[1] ?? ''}`,
          ),
        );
        continue;
      }
      const location = line.match(/^location\s*:\s*(.+)$/i);
      if (location?.[1]) {
        if (!isSameOriginRelativePath(location[1].trim().replace(/^['"]|['"]$/g, ''))) {
          issues.push(
            issue(
              'hosting-redirect',
              `${filename} Location destination is not a same-origin relative path literal: ${location[1]}`,
            ),
          );
        }
      } else if (looksLikeEtsyUrl(line) || destinationLooksExternal(line)) {
        scanRedirectDestination(line, filename, issues);
      }
    }
    return issues;
  }
  if (base.startsWith('astro.config.')) {
    const redirectBlock = contents.match(/redirects\s*:\s*\{([\s\S]*?)\}/);
    if (redirectBlock?.[1]) {
      for (const match of redirectBlock[1].matchAll(/:\s*['"]([^'"]+)['"]/g)) {
        if (match[1]) {
          scanRedirectDestination(match[1], filename, issues);
        }
      }
    }
    if (/etsy\.com/i.test(contents) && /redirect/i.test(contents)) {
      issues.push(issue('hosting-redirect', `${filename} redirects to an Etsy host`));
    }
    return issues;
  }
  if (base.endsWith('.json') || base.endsWith('.jsonc')) {
    const withoutComments = contents.replace(/^\s*\/\/.*$/gm, '');
    scanJsonRedirects(withoutComments, filename, issues);
    return issues;
  }
  if (
    base.endsWith('.js') ||
    base.endsWith('.ts') ||
    base.endsWith('.mjs') ||
    base.endsWith('.cjs')
  ) {
    scanWorkerRedirectSource(contents, filename, issues);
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
