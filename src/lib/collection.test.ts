import { describe, expect, it } from 'vitest';
import {
  COLLECTION_TODO_PLACEHOLDER,
  assertCollectionCopy,
  collectionCopyIsMissing,
  collectionDocumentTitle,
  collectionFaqHeading,
  findCollectionTodoPlaceholders,
  pieceCountLabel,
  sortCollectionPieces,
} from './collection';

const filledCopy = {
  slug: 'mugs',
  title: 'Handmade stoneware mugs',
  intro: 'Wheel-thrown mugs for slow coffees.',
  faqHeading: 'Mug FAQ',
  buyingGuide: {
    eyebrow: 'MUG BUYING GUIDE',
    heading: 'Find your daily mug',
    sections: [
      { title: 'Sizing & shape', body: 'Think about what you pour most often.' },
      { title: 'Warmth & feel', body: 'Stoneware takes a moment to warm through.' },
      { title: 'Clay & glaze', body: 'Look at the rim, handle, and foot.' },
      { title: 'Finding a set', body: 'Start with a shared clay or glaze colour.' },
      { title: 'Care & availability', body: 'Read the care notes on the listing.' },
    ],
  },
  faqs: [
    { question: 'Are the mugs dishwasher safe?', answer: 'Check the listing.' },
    { question: 'How much does glaze vary?', answer: 'Each mug is glazed by hand.' },
    { question: 'How do I choose capacity?', answer: 'Think about what you pour.' },
    { question: 'What does Made to Order mean?', answer: 'The mug is finished after purchase.' },
  ],
};

describe('sortCollectionPieces', () => {
  it('lists every available piece before every sold-out piece, each group by sortOrder', () => {
    const sorted = sortCollectionPieces([
      { id: 'sold-out-sort-cup', data: { availability: 'sold-out', sortOrder: 0 } },
      { id: 'olive-dip-mug', data: { availability: 'sold-out', sortOrder: 3 } },
      { id: 'umber-coffee-mug', data: { availability: 'available', sortOrder: 2 } },
      { id: 'speckled-latte-mug', data: { availability: 'available', sortOrder: 1 } },
      { id: 'honey-espresso-cup', data: { availability: 'made-to-order', sortOrder: 1 } },
    ]);

    expect(sorted.map((piece) => piece.id)).toEqual([
      'honey-espresso-cup',
      'speckled-latte-mug',
      'umber-coffee-mug',
      'sold-out-sort-cup',
      'olive-dip-mug',
    ]);
  });
});

describe('pieceCountLabel', () => {
  it('uses the singular form only for one piece', () => {
    expect(pieceCountLabel(0)).toBe('0 pieces');
    expect(pieceCountLabel(1)).toBe('1 piece');
    expect(pieceCountLabel(3)).toBe('3 pieces');
  });
});

describe('collection metadata helpers', () => {
  it('builds a unique document title and FAQ heading', () => {
    expect(collectionDocumentTitle('Handmade stoneware mugs')).toBe(
      'Handmade stoneware mugs — Karaft Art',
    );
    expect(collectionFaqHeading('mugs', 'Mug FAQ')).toBe('Mug FAQ');
    expect(collectionFaqHeading('cups', undefined)).toBe('Cups FAQ');
  });
});

describe('collection copy gates', () => {
  it('detects missing intro, guide, or FAQ copy', () => {
    expect(collectionCopyIsMissing(filledCopy)).toBe(false);
    expect(collectionCopyIsMissing({ ...filledCopy, intro: '   ' })).toBe(true);
    expect(
      collectionCopyIsMissing({
        ...filledCopy,
        faqs: filledCopy.faqs.slice(0, 3),
      }),
    ).toBe(true);
  });

  it('lets preview builds keep draft copy and TODO placeholders', () => {
    expect(() =>
      assertCollectionCopy(
        {
          ...filledCopy,
          intro: COLLECTION_TODO_PLACEHOLDER,
        },
        { production: false },
      ),
    ).not.toThrow();
  });

  it('fails every build when required copy is missing', () => {
    expect(() =>
      assertCollectionCopy({ ...filledCopy, intro: '' }, { production: false }),
    ).toThrow(/missing intro, buying guide, or FAQ copy/);
  });

  it('fails production builds on a TODO placeholder', () => {
    expect(
      findCollectionTodoPlaceholders({
        ...filledCopy,
        intro: COLLECTION_TODO_PLACEHOLDER,
      }),
    ).toContain(COLLECTION_TODO_PLACEHOLDER);
    expect(() =>
      assertCollectionCopy(
        {
          ...filledCopy,
          faqs: [
            ...filledCopy.faqs.slice(0, 3),
            { question: 'Where can I buy?', answer: 'TODO: write the answer.' },
          ],
        },
        { production: true },
      ),
    ).toThrow(/TODO placeholder/);
  });

  it('passes a production build when the existing copy has no TODO placeholder', () => {
    expect(() =>
      assertCollectionCopy(filledCopy, { production: true }),
    ).not.toThrow();
  });

  it('ignores TODO text that lives only in the unrendered markdown body', () => {
    expect(() =>
      assertCollectionCopy(
        {
          ...filledCopy,
          body: 'TODO: internal note that is not rendered on the page.',
        },
        { production: true },
      ),
    ).not.toThrow();
  });
});
