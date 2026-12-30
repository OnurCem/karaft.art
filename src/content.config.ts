import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { piecesOverlayStubLoader } from './lib/loaders/pieces';
import { collectionSchema, pieceOverlaySchema } from './lib/schemas';

const pieces = defineCollection({
  loader: piecesOverlayStubLoader(),
  schema: pieceOverlaySchema,
});

const catalogCollections = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/collections' }),
  schema: collectionSchema,
});

export const collections = {
  pieces,
  collections: catalogCollections,
};
