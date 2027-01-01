import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse as parseYaml } from 'yaml';
import { describe, expect, it } from 'vitest';
import { LEGAL_SLUGS, legalSchema } from '../lib/schemas/legal';
import { HOSTING_PROVIDER_PLACEHOLDER } from '../lib/legal';
import {
  APPROVED_CONTACT_EMAIL,
  APPROVED_LEGAL_NAME,
} from '../lib/site';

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
    '%s is a pending draft with a last-updated date and no PENDING placeholders',
    async (slug) => {
      const page = await loadLegal(slug);

      expect(page.data.approval).toBe('pending');
      expect(page.data.lastUpdated).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(page.body.trim().length).toBeGreaterThan(0);
      expect(page.body).toContain('https://karaftart.etsy.com');
      expect(page.body).toContain('Share & Save');
      expect(page.body).not.toContain('[CONTACT EMAIL PENDING]');
      expect(page.body).not.toContain('[LEGAL NAME PENDING]');
      expect(page.body).not.toMatch(/www\.etsy\.com\/shop/i);
      expect(page.body).not.toContain(
        "The text is a draft for the studio owner's approval.",
      );
      expect(page.body).not.toContain('It is not legal advice.');
    },
  );

  it('both pages contain the approved contact email from the constant', async () => {
    for (const slug of LEGAL_SLUGS) {
      const page = await loadLegal(slug);
      expect(page.body).toContain(APPROVED_CONTACT_EMAIL);
      expect(page.body).toContain(`mailto:${APPROVED_CONTACT_EMAIL}`);
    }
  });

  it('both pages name the legal person', async () => {
    for (const slug of LEGAL_SLUGS) {
      const page = await loadLegal(slug);
      expect(page.body).toContain(APPROVED_LEGAL_NAME);
    }
  });

  it('uses the simplified terms wording with Provider and Contact sections', async () => {
    const terms = await loadLegal('terms');

    expect(terms.body).toContain(
      'karaft.art is a static showcase of handmade ceramics by Karaft Art',
    );
    expect(terms.body).toContain(
      'purchases happen on Etsy',
    );
    expect(terms.body).toContain(
      'Etsy Share & Save links',
    );
    expect(terms.body).toContain('part of its transaction fees');
    expect(terms.body).toContain(
      "come from the Karaft Art Etsy shop through Etsy's API",
    );
    expect(terms.body).toContain('check the listing on Etsy for current information');
    expect(terms.body).toContain('## Provider');
    expect(terms.body).toContain(
      `${APPROVED_LEGAL_NAME}, provides this website`,
    );
    expect(terms.body).toContain(
      `DISCLAIMER: THIS APPLICATION IS SOLELY PROVIDED BY ${APPROVED_LEGAL_NAME}`,
    );
    expect(terms.body).toContain('## Contact');
    expect(terms.body).toContain(
      `Questions about this website or support for it: [${APPROVED_CONTACT_EMAIL}]`,
    );

    expect(terms.body).not.toContain('## About this website');
    expect(terms.body).not.toContain('## Etsy trademark');
    expect(terms.body).not.toContain('## Changes to this page');
    expect(terms.body).not.toContain('## Purchases happen on Etsy');
    expect(terms.body).not.toContain('## Catalog information');
  });

  it('uses the simplified privacy wording with data controller, hosting, and rights', async () => {
    const privacy = await loadLegal('privacy');

    expect(privacy.body).toContain('## Data controller');
    expect(privacy.body).toContain(
      `${APPROVED_LEGAL_NAME}, is the data controller for karaft.art`,
    );

    expect(privacy.body).toContain('## Cookies, analytics, and tracking');
    expect(privacy.body).toContain('does not set cookies');
    expect(privacy.body).toContain('analytics, pixels, forms, accounts, or other tracking');
    expect(privacy.body).toContain(
      'The hosting provider may set cookies that are necessary to deliver and secure the site',
    );

    expect(privacy.body).toContain('## Third-party services');
    expect(privacy.body).toContain("Etsy's and Instagram's own terms and privacy policies");
    expect(privacy.body).toContain("Share & Save links");

    expect(privacy.body).toContain('## Hosting');
    expect(privacy.body).toContain(HOSTING_PROVIDER_PLACEHOLDER);
    expect(privacy.body).toContain(
      "data controller's legitimate interest",
    );
    expect(privacy.body).toContain('KVKK Art. 5(2)(f)');
    expect(privacy.body).toContain('GDPR Art. 6(1)(f)');
    expect(privacy.body).toContain('KVKK Art. 5(2)(c)');
    expect(privacy.body).toContain('GDPR Art. 6(1)(b)');
    expect(privacy.body).toContain(APPROVED_CONTACT_EMAIL);
    expect(privacy.body).toContain('Google (Gmail)');
    expect(privacy.body).toContain(
      'Emails are kept until the enquiry is resolved and then deleted',
    );

    expect(privacy.body).toContain('## Your rights');
    expect(privacy.body).toContain('KVKK (Law No. 6698) Art. 11');
    expect(privacy.body).toContain('to learn whether your personal data is processed');
    expect(privacy.body).toContain('to request restriction of processing');
    expect(privacy.body).toContain('to data portability');
    expect(privacy.body).toContain('claim compensation for damage');
    expect(privacy.body).toContain(
      'Turkish Personal Data Protection Board (KVKK) under KVKK Art. 14',
    );
    expect(privacy.body).toContain(
      'lodge a complaint with a data protection supervisory authority',
    );
    expect(privacy.body).toContain(`contact [${APPROVED_CONTACT_EMAIL}]`);

    expect(privacy.body).not.toContain('## About this website');
    expect(privacy.body).not.toContain('## Etsy trademark');
    expect(privacy.body).not.toContain('## Changes to this page');
    expect(privacy.body).not.toContain('## Purchases happen on Etsy');
    expect(privacy.body).not.toContain('## Other sites');
  });
});
