import { getCollection, getEntry, type CollectionEntry } from 'astro:content';
import {
  assertCollectionCopy,
  isKaraftProductionBuild,
  type CollectionSlug,
} from './collection';
import {
  assertHomeCopy,
  currentHomeCopy,
  pieceCoverImage,
  pieceLifestyleImage,
  resolveHomeCatalog,
  type HomeCollectionCardSlot,
  type HomeHeroSlot,
} from './home';
import { COLLECTION_SLUGS } from './schemas/ids';

type PublishedPiece = CollectionEntry<'pieces'>;

function heroImageFor(slot: HomeHeroSlot<PublishedPiece>) {
  switch (slot.kind) {
    case 'featured':
    case 'catalog': {
      const image = pieceLifestyleImage(slot.piece.data.images);
      if (!image) {
        return { kind: 'neutral' as const };
      }
      return { kind: slot.kind, piece: slot.piece, image };
    }
    case 'neutral':
      return { kind: 'neutral' as const };
    default: {
      const exhaustive: never = slot;
      throw new Error(`Unhandled hero slot: ${String(exhaustive)}`);
    }
  }
}

function collectionCardFor(
  slug: CollectionSlug,
  slot: HomeCollectionCardSlot<PublishedPiece>,
) {
  switch (slot.kind) {
    case 'available':
    case 'sold-out': {
      const image = pieceCoverImage(slot.piece.data.images);
      if (!image) {
        return { slug, kind: 'neutral' as const };
      }
      return { slug, kind: slot.kind, piece: slot.piece, image };
    }
    case 'neutral':
      return { slug, kind: 'neutral' as const };
    default: {
      const exhaustive: never = slot;
      throw new Error(`Unhandled collection card slot: ${String(exhaustive)}`);
    }
  }
}

export async function loadHomePage() {
  assertHomeCopy(currentHomeCopy(), {
    production: isKaraftProductionBuild(),
  });

  for (const slug of COLLECTION_SLUGS) {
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
      },
      { production: isKaraftProductionBuild() },
    );
  }

  const pieces = await getCollection('pieces');
  const resolved = resolveHomeCatalog(pieces);
  for (const warning of resolved.warnings) {
    console.warn(warning);
  }

  return {
    hero: heroImageFor(resolved.hero),
    collectionCards: COLLECTION_SLUGS.map((slug) =>
      collectionCardFor(slug, resolved.collectionCards[slug]),
    ),
    kilnPieces: resolved.kilnPieces,
  };
}
