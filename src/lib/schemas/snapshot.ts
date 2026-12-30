import { z } from 'astro/zod';
import { digitIdSchema, publishedListingStateSchema } from './ids';

const moneySchema = z.object({
  amount: z.number().int(),
  divisor: z.number().int().positive(),
  currency_code: z.string().length(3),
});

const snapshotImageSchema = z.object({
  listing_image_id: digitIdSchema,
  rank: z.number().int().positive(),
  url_fullxfull: z.url(),
  full_width: z.number().int().positive().nullable().optional(),
  full_height: z.number().int().positive().nullable().optional(),
  alt_text: z.string().nullable().optional(),
  hex_code: z.string().nullable().optional(),
  /** Local file written by the sync; required later when the loader exposes image(). */
  local_path: z.string().min(1).optional(),
});

const snapshotVideoSchema = z.object({
  video_id: digitIdSchema,
  video_url: z.url(),
  thumbnail_url: z.url(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  video_state: z.enum(['active', 'inactive', 'deleted', 'flagged']),
  local_path: z.string().min(1).optional(),
  local_poster_path: z.string().min(1).optional(),
});

/**
 * One listing in the build-local Etsy snapshot.
 * Field names follow the Etsy API so the sync can copy them with little renaming.
 * Price may be omitted for sold-out listings that are not publicly displayable.
 */
export const etsySnapshotListingSchema = z.object({
  listing_id: digitIdSchema,
  shop_id: digitIdSchema,
  title: z.string().min(1),
  description: z.string(),
  state: publishedListingStateSchema,
  quantity: z.number().int().nonnegative(),
  price: moneySchema.nullable().optional(),
  url: z.url(),
  images: z.array(snapshotImageSchema),
  videos: z.array(snapshotVideoSchema).optional(),
  item_weight: z.number().positive().nullable().optional(),
  item_weight_unit: z.enum(['oz', 'lb', 'g', 'kg']).nullable().optional(),
  item_length: z.number().positive().nullable().optional(),
  item_width: z.number().positive().nullable().optional(),
  item_height: z.number().positive().nullable().optional(),
  item_dimensions_unit: z
    .enum(['in', 'ft', 'mm', 'cm', 'm', 'yd', 'inches'])
    .nullable()
    .optional(),
  taxonomy_id: z.number().int().positive().nullable().optional(),
  shop_section_id: digitIdSchema.nullable().optional(),
  tags: z.array(z.string()).optional(),
  readiness_state_id: digitIdSchema.nullable().optional(),
  has_variations: z.boolean().optional(),
  is_private: z.boolean().optional(),
});

/**
 * Build-local snapshot written by the Etsy sync (ADR 0001).
 * Shared by the sync, the content loader, fixtures, and tests.
 */
export const etsySnapshotSchema = z.object({
  shop_id: digitIdSchema,
  generated_at: z.iso.datetime(),
  listings: z.array(etsySnapshotListingSchema),
  retired_listing_ids: z.array(digitIdSchema).default([]),
});

export type EtsySnapshot = z.infer<typeof etsySnapshotSchema>;
export type EtsySnapshotListing = z.infer<typeof etsySnapshotListingSchema>;
