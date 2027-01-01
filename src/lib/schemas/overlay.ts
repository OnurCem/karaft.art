import { z } from 'astro/zod';
import { isIsoDate } from '../care-confirmation';
import { overlayBuyUrlError } from '../etsy/share-save';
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

const isoDateSchema = z.string().refine(isIsoDate, {
  message: 'Must be an ISO date (YYYY-MM-DD) or ISO-8601 timestamp',
});

/**
 * Editorial overlay frontmatter for `src/content/pieces/<slug>.md` (ADR 0002).
 * The markdown body is the piece story and is not part of this schema.
 *
 * `careConfirmedBy` and `careConfirmedAt` are optional in the schema so
 * fixture and non-production overlays can omit them. Production builds
 * require both fields whenever `careVerified` is true or any food-safe,
 * lead-free, microwave-safe or dishwasher-safe flag is true.
 *
 * Pass the overlay slug so buy-URL errors name the piece.
 */
export function createPieceOverlaySchema(piece?: string) {
  return z
    .object({
      etsyListingId: digitIdSchema,
      category: pieceCategorySchema,
      glaze: z.string().min(1),
      specLine: z.string().min(1),
      specifications: specificationsSchema,
      care: careFlagsSchema,
      careVerified: z.boolean().default(false),
      /**
       * Owner confirmation that care claims on this overlay were checked.
       * Production builds require `owner` together with `careConfirmedAt`
       * before `careVerified` or any care flag may be true.
       */
      careConfirmedBy: z.literal('owner').optional(),
      /** ISO date or timestamp of the owner confirmation. */
      careConfirmedAt: isoDateSchema.optional(),
      pairsWith: z.array(z.string().min(1)).default([]),
      featured: z.boolean().default(false),
      sortOrder: z.number().int().default(0),
      /** Set by hand. Never derived from Etsy tags, titles, or shop-endpoint absence (ADR 0002, MC-05). */
      mature: z.boolean().default(false),
      imageRoles: z.record(digitIdSchema, imageRoleSchema).optional(),
      fulfillment: fulfillmentLabelSchema.optional(),
      // z.url() trims surrounding whitespace. Keep the raw string so a padded
      // buy URL is rejected instead of silently accepted after trim.
      etsyShareSaveUrl: z.string().optional(),
    })
    .strict()
    .superRefine((overlay, context) => {
      const hasBy = overlay.careConfirmedBy !== undefined;
      const hasAt = overlay.careConfirmedAt !== undefined;
      if (hasBy !== hasAt) {
        context.addIssue({
          code: 'custom',
          message:
            'careConfirmedBy and careConfirmedAt must be set together (careConfirmedBy: owner and an ISO date).',
          path: hasBy ? ['careConfirmedAt'] : ['careConfirmedBy'],
        });
      }

      if (overlay.etsyShareSaveUrl !== undefined) {
        const buyUrlError = overlayBuyUrlError({
          piece: piece ?? overlay.etsyListingId,
          listingId: overlay.etsyListingId,
          url: overlay.etsyShareSaveUrl,
        });
        if (buyUrlError) {
          context.addIssue({
            code: 'custom',
            message: buyUrlError,
            path: ['etsyShareSaveUrl'],
          });
        }
      }
    });
}

export const pieceOverlaySchema = createPieceOverlaySchema();

export type PieceOverlay = z.infer<typeof pieceOverlaySchema>;
