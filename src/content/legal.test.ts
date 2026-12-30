import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse as parseYaml } from 'yaml';
import { describe, expect, it } from 'vitest';
import {
  CONTACT_EMAIL_PLACEHOLDER,
  LEGAL_NAME_PLACEHOLDER,
} from '../lib/legal';
import { LEGAL_SLUGS, legalSchema } from '../lib/schemas/legal';
import { ETSY_TRADEMARK_NOTICE } from '../lib/site';

const FRONTMATTER_PATTERN = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/;
const legalDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  'legal',
);

async function loadLegal(slug: string) {
  const raw = await readFile(path.join(legalDir, `${slug}.md`), 'utf8');
  const match = FRONTMATTER_PATTERN.exec(raw);
  if (!match) {
    throw new Error(`Legal ${slug}.md is missing YAML frontmatter.`);
  }

  const parsed: unknown = parseYaml(match[1] ?? '');
  return {
    data: legalSchema.parse(parsed),
    body: match[2] ?? '',
  };
}

describe('legal content', () => {
  it('includes terms and privacy markdown files', async () => {
    const filenames = (await readdir(legalDir))
      .filter((name) => name.endsWith('.md'))
      .sort();

    expect(filenames).toEqual(['privacy.md', 'terms.md']);
  });

  it.each(LEGAL_SLUGS)(
    '%s is a pending draft with a last-updated date and contact placeholder',
    async (slug) => {
      const page = await loadLegal(slug);

      expect(page.data.approval).toBe('pending');
      expect(page.data.lastUpdated).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(page.body.trim().length).toBeGreaterThan(0);
      expect(page.body).toContain(CONTACT_EMAIL_PLACEHOLDER);
      expect(page.body).toContain('Izmir, Turkey');
      expect(page.body).toContain('https://karaftart.etsy.com');
      expect(page.body).toContain('Share & Save');
      expect(page.body).toContain(ETSY_TRADEMARK_NOTICE);
      expect(page.body).toContain(`<p>${ETSY_TRADEMARK_NOTICE}</p>`);
      expect(page.body).not.toMatch(/www\.etsy\.com\/shop/i);
      expect(page.body).not.toContain(
        "The text is a draft for the studio owner's approval.",
      );
      expect(page.body).not.toContain('It is not legal advice.');
    },
  );

  it('uses the reviewed terms wording for contact, Share & Save, catalog, and provider', async () => {
    const terms = await loadLegal('terms');

    expect(terms.body).toContain(
      'This page describes karaft.art, the website of Karaft Art, a handmade ceramics studio in Izmir, Turkey.',
    );
    expect(terms.body).toContain(
      `Questions about this website or support for it: ${CONTACT_EMAIL_PLACEHOLDER}`,
    );
    expect(terms.body).toContain(
      'Links from this site to karaftart.etsy.com take you directly to the Karaft Art shop or to a listing in that shop on Etsy, without an automatic redirect. These links are Etsy Share & Save links. If you buy from Karaft Art on Etsy after following one, Etsy may refund part of its transaction fees to Karaft Art.',
    );
    expect(terms.body).toContain(
      "Those details are taken from the Karaft Art Etsy shop through Etsy's API. Some pieces also have descriptions and specifications written by Karaft Art for this website.",
    );
    expect(terms.body).toContain('## Provider');
    expect(terms.body).toContain(
      'Karaft Art provides this website for you to view its work and follow links to its shop on Etsy.',
    );
    expect(terms.body).toContain(LEGAL_NAME_PLACEHOLDER);
    expect(terms.body).toContain(
      'DISCLAIMER: THIS APPLICATION IS SOLELY PROVIDED BY [LEGAL NAME PENDING]',
    );
    expect(terms.body.indexOf('## Provider')).toBeLessThan(
      terms.body.indexOf('## Changes to this page'),
    );
  });

  it('uses the reviewed privacy wording for contact and Share & Save', async () => {
    const privacy = await loadLegal('privacy');

    expect(privacy.body).toContain(
      'This page describes how karaft.art handles information. karaft.art is the website of Karaft Art, a handmade ceramics studio in Izmir, Turkey.',
    );
    expect(privacy.body).toContain(
      `Questions about privacy on this website, including requests about your personal data: ${CONTACT_EMAIL_PLACEHOLDER}`,
    );
    expect(privacy.body).toContain(
      'Links from this site to karaftart.etsy.com are Etsy Share & Save links. Etsy uses them to record visits and purchases that come from this site, and Karaft Art can see statistics on those visits and purchases in its Etsy account.',
    );
    expect(privacy.body).not.toContain(LEGAL_NAME_PLACEHOLDER);
  });

  it('states that the site uses no cookies, analytics, pixels, or tracking', async () => {
    const privacy = await loadLegal('privacy');
    expect(privacy.body).toMatch(/does not use cookies/i);
    expect(privacy.body).toMatch(/analytics, pixels, or other tracking/i);
    expect(privacy.body).toContain(
      'The hosting provider for karaft.art is not final.',
    );
  });
});
