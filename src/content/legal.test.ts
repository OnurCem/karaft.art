import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse as parseYaml } from 'yaml';
import { describe, expect, it } from 'vitest';
import { CONTACT_EMAIL_PLACEHOLDER } from '../lib/legal';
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
    },
  );

  it('states that the site uses no cookies, analytics, pixels, or tracking', async () => {
    const privacy = await loadLegal('privacy');
    expect(privacy.body).toMatch(/does not use cookies/i);
    expect(privacy.body).toMatch(/analytics, pixels, or other tracking/i);
  });
});
