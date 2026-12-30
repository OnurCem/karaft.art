import { getCollection, getEntry } from 'astro:content';
import {
  assertCollectionCopy,
  isKaraftProductionBuild,
  sortCollectionPieces,
  type CollectionSlug,
} from './collection';

export async function loadCollectionPage(slug: CollectionSlug) {
  const entry = await getEntry('collections', slug);
  if (!entry) {
    throw new Error(`Missing collection content: src/content/collections/${slug}.md`);
  }

  assertCollectionCopy(
    {
      slug,
      title: entry.data.title,
      intro: entry.data.intro,
      faqHeading: entry.data.faqHeading,
      buyingGuide: entry.data.buyingGuide,
      faqs: entry.data.faqs,
      reviewStatus: entry.data.reviewStatus,
      body: entry.body,
    },
    { production: isKaraftProductionBuild() },
  );

  const pieces = sortCollectionPieces(
    (await getCollection('pieces')).filter((piece) => piece.data.category === slug),
  );

  return { collection: entry.data, pieces };
}
