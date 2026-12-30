import { z } from 'astro/zod';

const buyingGuideSectionSchema = z.object({
  title: z.string().min(1),
  body: z.string().min(1),
});

const faqSchema = z.object({
  question: z.string().min(1),
  answer: z.string().min(1),
});

/**
 * Collection frontmatter for `src/content/collections/<slug>.md` (ADR 0002).
 * Each collection has an intro, a five-section buying guide, and 4–5 FAQs.
 */
export const collectionSchema = z.object({
  title: z.string().min(1),
  intro: z.string().min(1),
  buyingGuide: z.object({
    heading: z.string().min(1),
    sections: z.array(buyingGuideSectionSchema).length(5),
  }),
  faqs: z.array(faqSchema).min(4).max(5),
});

export type CollectionEntry = z.infer<typeof collectionSchema>;
