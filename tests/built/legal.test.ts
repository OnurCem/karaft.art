import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'node-html-parser';
import { parse as parseYaml } from 'yaml';
import { describe, expect, it } from 'vitest';
import {
  HOSTING_PROVIDER_PLACEHOLDER,
  LEGAL_DRAFT_NOTICE,
  shouldShowLegalDraftNotice,
} from '../../src/lib/legal';
import { legalSchema, type LegalSlug } from '../../src/lib/schemas/legal';
import {
  APPROVED_CONTACT_EMAIL,
  APPROVED_LEGAL_NAME,
  ETSY_TRADEMARK_NOTICE,
  SITE_LOCATION_LINE,
} from '../../src/lib/site';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../..');
const distDir = join(repoRoot, 'dist');

function collectHtmlFiles(directory: string): string[] {
  const files: string[] = [];

  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectHtmlFiles(path));
      continue;
    }
    if (entry.name.endsWith('.html')) {
      files.push(path);
    }
  }

  return files.sort();
}

function readDistHtml(relativePath: string): string {
  return readFileSync(join(distDir, relativePath), 'utf8');
}

const FRONTMATTER_PATTERN = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/;

function loadLegalSource(slug: LegalSlug) {
  const raw = readFileSync(
    join(repoRoot, 'src/content/legal', `${slug}.md`),
    'utf8',
  );
  const match = FRONTMATTER_PATTERN.exec(raw);
  if (!match) {
    throw new Error(`Legal ${slug}.md is missing YAML frontmatter.`);
  }
  return {
    data: legalSchema.parse(parseYaml(match[1] ?? '')),
    body: match[2] ?? '',
  };
}

describe('built legal pages', () => {
  const htmlFiles = collectHtmlFiles(distDir);

  it('builds /terms/ and /privacy/ with one H1 each', () => {
    const terms = parse(readDistHtml('terms/index.html'));
    const privacy = parse(readDistHtml('privacy/index.html'));

    expect(terms.querySelectorAll('h1')).toHaveLength(1);
    expect(privacy.querySelectorAll('h1')).toHaveLength(1);
    expect(terms.querySelector('h1')?.text.trim()).toBe('Terms of use');
    expect(privacy.querySelector('h1')?.text.trim()).toBe('Privacy policy');
    expect(terms.querySelector('title')?.text.trim()).toBe(
      'Terms of use · Karaft Art',
    );
    expect(privacy.querySelector('title')?.text.trim()).toBe(
      'Privacy policy · Karaft Art',
    );
  });

  it('shows the last-updated line and breadcrumb, and the draft notice only while approval is pending', () => {
    for (const slug of ['terms', 'privacy'] as const) {
      const source = loadLegalSource(slug);
      const root = parse(readDistHtml(`${slug}/index.html`));
      const time = root.querySelector('time[datetime]');
      expect(time?.getAttribute('datetime')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(root.text).toContain('Last updated');

      const expectDraft = shouldShowLegalDraftNotice({
        slug,
        body: source.body,
        lastUpdated: source.data.lastUpdated,
        approval: source.data.approval,
      });
      const draftNotice = root.querySelector('[data-legal-draft-notice]');
      if (expectDraft) {
        expect(draftNotice?.text.trim()).toBe(LEGAL_DRAFT_NOTICE);
      } else {
        expect(draftNotice).toBeNull();
      }

      const breadcrumb = root.querySelector('nav[aria-label="Breadcrumb"]');
      expect(breadcrumb).toBeTruthy();
      expect(root.querySelector('article.legal-page nav[aria-label="Breadcrumb"]')).toBeNull();
      expect(root.querySelectorAll('.legal-prose h2').length).toBeGreaterThan(0);
    }
  });

  it('renders the Etsy trademark notice in the footer, not duplicated in the legal prose', () => {
    for (const relativePath of ['terms/index.html', 'privacy/index.html']) {
      const root = parse(readDistHtml(relativePath));
      const footer = root.querySelector('footer');
      const notice = footer?.querySelector('[data-etsy-trademark-notice]');
      expect(notice?.text.trim()).toBe(ETSY_TRADEMARK_NOTICE);
    }
  });

  it('renders the legal name and contact email on both pages', () => {
    for (const relativePath of ['terms/index.html', 'privacy/index.html']) {
      const root = parse(readDistHtml(relativePath));
      const prose = root.querySelector('.legal-prose')?.text ?? '';
      expect(prose).toContain(APPROVED_LEGAL_NAME);
      expect(prose).toContain(APPROVED_CONTACT_EMAIL);
    }
  });

  it('renders data controller, cookies, hosting and rights sections on Privacy', () => {
    const root = parse(readDistHtml('privacy/index.html'));
    const prose = root.querySelector('.legal-prose')?.text ?? '';

    expect(prose).toContain('data controller');
    expect(prose).toContain('does not set cookies');
    expect(prose).toContain('hosting provider');
    expect(prose).toContain(
      HOSTING_PROVIDER_PLACEHOLDER.replace(/^\[|\]$/g, ''),
    );
    expect(prose).toContain('KVKK');
    expect(prose).toContain('GDPR');
    expect(prose).toContain('Turkish Personal Data Protection Board');
    expect(prose).toContain('supervisory authority');
  });

  it('renders Provider and Contact sections on Terms with the disclaimer', () => {
    const root = parse(readDistHtml('terms/index.html'));
    const prose = root.querySelector('.legal-prose')?.text ?? '';

    expect(prose).toContain('Provider');
    expect(prose).toContain('DISCLAIMER');
    expect(prose).toContain(APPROVED_LEGAL_NAME);
    expect(prose).toContain('Contact');
    expect(prose).toContain(APPROVED_CONTACT_EMAIL);
  });

  it('contains no PENDING contact or legal-name placeholders', () => {
    for (const relativePath of ['terms/index.html', 'privacy/index.html']) {
      const html = readDistHtml(relativePath);
      expect(html).not.toContain('[CONTACT EMAIL PENDING]');
      expect(html).not.toContain('[LEGAL NAME PENDING]');
    }
  });

  it('renders the shared header on both legal pages with no active main-nav item', () => {
    for (const relativePath of ['terms/index.html', 'privacy/index.html']) {
      const root = parse(readDistHtml(relativePath));
      const header = root.querySelector('header.site-header');
      expect(header, `${relativePath} is missing the site header`).toBeTruthy();
      expect(
        header?.querySelector('a[aria-label="Karaft Art home"]'),
      ).toBeTruthy();
      expect(header?.querySelector('nav[aria-label="Primary"]')).toBeTruthy();
      expect(
        header?.querySelectorAll('nav[aria-label="Primary"] a[aria-current="page"]'),
      ).toHaveLength(0);
    }
  });

  it('links Terms and Privacy from every built page footer, including 404', () => {
    expect(htmlFiles.some((file) => file.endsWith('404.html'))).toBe(true);
    expect(htmlFiles.some((file) => file.endsWith('terms/index.html'))).toBe(
      true,
    );
    expect(htmlFiles.some((file) => file.endsWith('privacy/index.html'))).toBe(
      true,
    );

    for (const file of htmlFiles) {
      const page = relative(distDir, file);
      const root = parse(readFileSync(file, 'utf8'));
      const footer = root.querySelector('footer');
      const bottom = footer?.querySelector('.site-footer__bottom');
      const studio = bottom?.querySelector('.site-footer__studio');
      const legalNav = footer?.querySelector('nav[aria-label="Legal"]');
      const terms = legalNav?.querySelector('a[href="/terms/"]');
      const privacy = legalNav?.querySelector('a[href="/privacy/"]');

      expect(footer, `${page} is missing a footer`).toBeTruthy();
      expect(studio?.text.trim()).toBe(SITE_LOCATION_LINE);
      expect(legalNav, `${page} is missing the Legal nav`).toBeTruthy();
      expect(terms?.text.trim()).toBe('Terms');
      expect(privacy?.text.trim()).toBe('Privacy');

      const bottomHtml = bottom?.innerHTML ?? '';
      expect(bottomHtml.indexOf('site-footer__studio')).toBeGreaterThan(-1);
      expect(bottomHtml.indexOf('aria-label="Legal"')).toBeGreaterThan(
        bottomHtml.indexOf('site-footer__studio'),
      );
    }
  });

  it('marks the current legal page footer link with aria-current="page"', () => {
    const terms = parse(readDistHtml('terms/index.html'));
    const privacy = parse(readDistHtml('privacy/index.html'));
    const home = parse(readDistHtml('index.html'));

    expect(
      terms
        .querySelector('nav[aria-label="Legal"] a[href="/terms/"]')
        ?.getAttribute('aria-current'),
    ).toBe('page');
    expect(
      terms
        .querySelector('nav[aria-label="Legal"] a[href="/privacy/"]')
        ?.getAttribute('aria-current'),
    ).toBeUndefined();

    expect(
      privacy
        .querySelector('nav[aria-label="Legal"] a[href="/privacy/"]')
        ?.getAttribute('aria-current'),
    ).toBe('page');
    expect(
      privacy
        .querySelector('nav[aria-label="Legal"] a[href="/terms/"]')
        ?.getAttribute('aria-current'),
    ).toBeUndefined();

    expect(
      home
        .querySelector('nav[aria-label="Legal"] a[href="/terms/"]')
        ?.getAttribute('aria-current'),
    ).toBeUndefined();
    expect(
      home
        .querySelector('nav[aria-label="Legal"] a[href="/privacy/"]')
        ?.getAttribute('aria-current'),
    ).toBeUndefined();
  });
});
