import { getCollection, getEntry } from 'astro:content';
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
  selectCollectionCardPieces,
  selectHeroPiece,
  selectKilnPieces,
} from './home';
import { COLLECTION_SLUGS } from './schemas/ids';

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
  const heroPiece = selectHeroPiece(pieces);
  if (!heroPiece) {
    throw new Error(
      'Home hero needs an available featured non-mature piece with an image.',
    );
  }

  const heroImage = pieceLifestyleImage(heroPiece.data.images);
  if (!heroImage) {
    throw new Error(`Home hero piece "${heroPiece.id}" is missing an image.`);
  }

  const selectedCollectionCards = selectCollectionCardPieces(pieces);
  const collectionCards = COLLECTION_SLUGS.map((slug: CollectionSlug) => {
    const piece = selectedCollectionCards[slug];
    const image = pieceCoverImage(piece.data.images);
    if (!image) {
      throw new Error(
        `Home collection card for "${slug}" is missing an image on "${piece.id}".`,
      );
    }
    return { slug, piece, image };
  });

  return {
    heroPiece,
    heroImage,
    collectionCards,
    kilnPieces: selectKilnPieces(pieces),
  };
}
