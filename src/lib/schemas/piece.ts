import type { ImageFunction } from 'astro:content';
import { z } from 'astro/zod';
import {
  isKaraftOverlayBuyUrl,
  KARAFT_ETSY_HOST,
  overlayBuyUrlError,
} from '../etsy/share-save';
import {
  PIECE_AVAILABILITIES,
  AVAILABILITY_LABELS,
} from '../loaders/availability';
import {
  digitIdSchema,
  fulfillmentLabelSchema,
  imageRoleSchema,
  pieceCategorySchema,
} from './ids';

const careFlagsSchema = z.object({
  foodSafe: z.boolean(),
  leadFree: z.boolean(),
  microwaveSafe: z.boolean(),
  dishwasherSafe: z.boolean(),
});

const specificationsSchema = z.object({
  capacity: z.string().min(1),
  clayAndFiring: z.string().min(1),
  dimensions: z.string().min(1).optional(),
  weight: z.string().min(1).optional(),
});

const priceSchema = z
  .object({
    amount: z.number().int(),
    divisor: z.number().int().positive(),
    currency: z.string().length(3),
    value: z.number().positive(),
  })
  .nullable();

const shareSaveUrlSchema = z
  .url()
  .refine(isKaraftOverlayBuyUrl, {
    message: `Must be the canonical listing URL https://${KARAFT_ETSY_HOST}/listing/<id>/<slug> with no trailing slash, query, fragment, userinfo, port, encoding or extra segments`,
  });

/**
 * Merged `pieces` collection entry (ADR 0001, 0002, 0003).
 * Media uses the content-collection `image()` helper on local files.
 */
export function pieceEntrySchema(image: ImageFunction) {
  const imageSrc = image();

  return z.object({
    etsyListingId: digitIdSchema,
    title: z.string().min(1),
    description: z.string(),
    category: pieceCategorySchema,
    glaze: z.string().min(1),
    specLine: z.string().min(1),
    specifications: specificationsSchema,
    care: careFlagsSchema,
    careVerified: z.boolean(),
    careConfirmedBy: z.literal('owner').optional(),
    careConfirmedAt: z.string().min(1).optional(),
    pairsWith: z.array(z.string().min(1)),
    featured: z.boolean(),
    sortOrder: z.number().int(),
    mature: z.boolean(),
    fulfillment: fulfillmentLabelSchema.optional(),
    availability: z.enum(PIECE_AVAILABILITIES),
    availabilityLabel: z.enum([
      AVAILABILITY_LABELS.available,
      AVAILABILITY_LABELS['sold-out'],
      AVAILABILITY_LABELS['made-to-order'],
    ]),
    quantity: z.number().int().nonnegative(),
    price: priceSchema,
    etsyUrl: z.url(),
    etsyShareSaveUrl: shareSaveUrlSchema,
    etsyShareSaveVerified: z.boolean(),
    images: z.array(
      z.object({
        listingImageId: digitIdSchema,
        rank: z.number().int().positive(),
        role: imageRoleSchema.optional(),
        alt: z.string().min(1),
        hexCode: z.string().nullable(),
        width: z.number().int().positive().nullable(),
        height: z.number().int().positive().nullable(),
        src: imageSrc,
      }),
    ),
    video: z
      .object({
        videoId: digitIdSchema,
        width: z.number().int().positive(),
        height: z.number().int().positive(),
        localPath: z.string().min(1),
        posterSrc: imageSrc.nullable(),
      })
      .nullable(),
  }).superRefine((piece, context) => {
    const buyUrlError = overlayBuyUrlError({
      piece: piece.etsyListingId,
      listingId: piece.etsyListingId,
      url: piece.etsyShareSaveUrl,
    });
    if (buyUrlError) {
      context.addIssue({
        code: 'custom',
        message: buyUrlError,
        path: ['etsyShareSaveUrl'],
      });
    }
  });
}

export type PieceEntryData = z.infer<ReturnType<typeof pieceEntrySchema>>;
