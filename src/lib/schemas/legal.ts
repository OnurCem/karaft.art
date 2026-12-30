import { z } from 'astro/zod';

export const LEGAL_APPROVAL_STATUSES = ['pending', 'approved'] as const;
export const legalApprovalStatusSchema = z.enum(LEGAL_APPROVAL_STATUSES);

export const LEGAL_SLUGS = ['terms', 'privacy'] as const;
export const legalSlugSchema = z.enum(LEGAL_SLUGS);

const isoDateSchema = z
  .union([
    z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD'),
    z.date(),
  ])
  .transform((value) => {
    if (value instanceof Date) {
      return value.toISOString().slice(0, 10);
    }
    return value;
  });

/**
 * Frontmatter for `src/content/legal/<slug>.md`.
 * Copy stays `approval: pending` until the owner approves it.
 */
export const legalSchema = z.object({
  title: z.string().min(1),
  description: z.string().min(1),
  lastUpdated: isoDateSchema,
  approval: legalApprovalStatusSchema,
});

export type LegalEntry = z.infer<typeof legalSchema>;
export type LegalApprovalStatus = z.infer<typeof legalApprovalStatusSchema>;
export type LegalSlug = z.infer<typeof legalSlugSchema>;
