import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse as parseYaml } from 'yaml';
import { describe, expect, it } from 'vitest';
import { COLLECTION_SLUGS, collectionSchema } from '../lib/schemas';

const FRONTMATTER_PATTERN = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/;
const collectionsDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  'collections',
);

async function loadCollection(slug: string) {
  const raw = await readFile(path.join(collectionsDir, `${slug}.md`), 'utf8');
  const match = FRONTMATTER_PATTERN.exec(raw);
  if (!match) {
    throw new Error(`Collection ${slug}.md is missing YAML frontmatter.`);
  }

  const parsed: unknown = parseYaml(match[1] ?? '');
  return collectionSchema.parse(parsed);
}

describe('collection content', () => {
  it('includes mugs, cups, and plates markdown files', async () => {
    const filenames = (await readdir(collectionsDir))
      .filter((name) => name.endsWith('.md'))
      .sort();

    expect(filenames).toEqual(['cups.md', 'mugs.md', 'plates.md']);
  });

  it.each(COLLECTION_SLUGS)(
    '%s has an intro, exactly five buying-guide sections, and 4–5 FAQs',
    async (slug) => {
      const collection = await loadCollection(slug);

      expect(collection.intro.trim().length).toBeGreaterThan(0);
      expect(collection.buyingGuide.sections).toHaveLength(5);
      expect(collection.faqs.length).toBeGreaterThanOrEqual(4);
      expect(collection.faqs.length).toBeLessThanOrEqual(5);

      for (const section of collection.buyingGuide.sections) {
        expect(section.title.trim().length).toBeGreaterThan(0);
        expect(section.body.trim().length).toBeGreaterThan(0);
      }

      for (const faq of collection.faqs) {
        expect(faq.question.trim().length).toBeGreaterThan(0);
        expect(faq.answer.trim().length).toBeGreaterThan(0);
      }
    },
  );

  it('marks cups and plates as pending owner review', async () => {
    const cups = await loadCollection('cups');
    const plates = await loadCollection('plates');
    const mugs = await loadCollection('mugs');

    expect(cups.reviewStatus).toBe('pending-owner-review');
    expect(plates.reviewStatus).toBe('pending-owner-review');
    expect(mugs.reviewStatus).toBe('from-pdf');
  });
});
