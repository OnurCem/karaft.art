import { z } from 'astro/zod';
import { isKaraftShareSaveUrl, KARAFT_ETSY_HOST } from '../etsy/share-save';
import {
  digitIdSchema,
  fulfillmentLabelSchema,
  imageRoleSchema,
  pieceCategorySchema,
} from './ids';

const careFlagsSchema = z
  .object({
    foodSafe: z.boolean(),
    leadFree: z.boolean(),
    microwaveSafe: z.boolean(),
    dishwasherSafe: z.boolean(),
  })
  .strict();

const specificationsSchema = z
  .object({
    capacity: z.string().min(1),
    clayAndFiring: z.string().min(1),
    dimensions: z.string().min(1).optional(),
    weight: z.string().min(1).optional(),
  })
  .strict();

/**
 * Editorial overlay frontmatter for `src/content/pieces/<slug>.md` (ADR 0002).
 * The markdown body is the piece story and is not part of this schema.
 */
export const pieceOverlaySchema = z.object({
  etsyListingId: digitIdSchema,
  category: pieceCategorySchema,
  glaze: z.string().min(1),
  specLine: z.string().min(1),
  specifications: specificationsSchema,
  care: careFlagsSchema,
  careVerified: z.boolean().default(false),
  pairsWith: z.array(z.string().min(1)).default([]),
  featured: z.boolean().default(false),
  sortOrder: z.number().int().default(0),
  /** Set by hand. Never derived from Etsy tags, titles, or shop-endpoint absence (ADR 0002, MC-05). */
  mature: z.boolean().default(false),
  imageRoles: z.record(digitIdSchema, imageRoleSchema).optional(),
  fulfillment: fulfillmentLabelSchema.optional(),
  etsyShareSaveUrl: z
    .url()
    .refine(isKaraftShareSaveUrl, {
      message: `Must be an https URL on ${KARAFT_ETSY_HOST} without userinfo or a port`,
    })
    .optional(),
}).strict();

export type PieceOverlay = z.infer<typeof pieceOverlaySchema>;
