import { z } from 'astro/zod';

/** Etsy numeric IDs stored as digit strings so overlay and snapshot IDs compare cleanly. */
export const digitIdSchema = z
  .union([z.string().regex(/^\d+$/, 'Must be a string of digits'), z.number().int().positive()])
  .transform((value) => String(value));

export const PIECE_CATEGORIES = ['mugs', 'cups', 'plates'] as const;
export const pieceCategorySchema = z.enum(PIECE_CATEGORIES);

export const IMAGE_ROLES = ['front', 'rim', 'base', 'lifestyle'] as const;
export const imageRoleSchema = z.enum(IMAGE_ROLES);
export type ImageRole = z.infer<typeof imageRoleSchema>;

/** ADR 0003: only active and sold_out listings are publishable. */
export const PUBLISHED_LISTING_STATES = ['active', 'sold_out'] as const;
export const publishedListingStateSchema = z.enum(PUBLISHED_LISTING_STATES);

export const FULFILLMENT_LABELS = ['made-to-order'] as const;
export const fulfillmentLabelSchema = z.enum(FULFILLMENT_LABELS);

export const COLLECTION_SLUGS = ['mugs', 'cups', 'plates'] as const;
export const collectionSlugSchema = z.enum(COLLECTION_SLUGS);
