import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { piecesLoader } from './lib/loaders/pieces';
import { collectionSchema, legalSchema, pieceEntrySchema } from './lib/schemas';

const pieces = defineCollection({
  loader: piecesLoader(),
  schema: ({ image }) => pieceEntrySchema(image),
});

const catalogCollections = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/collections' }),
  schema: collectionSchema,
});

const legal = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/legal' }),
  schema: legalSchema,
});

export const collections = {
  pieces,
  collections: catalogCollections,
  legal,
};
