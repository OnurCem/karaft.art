import { describe, expect, it } from 'vitest';
import {
  HOME_TODO_PLACEHOLDER,
  assertHomeCopy,
  currentHomeCopy,
  findHomeTodoPlaceholders,
  isHomeEligiblePiece,
  pieceLifestyleImage,
  selectCollectionCardPiece,
  selectHeroPiece,
  selectKilnPieces,
  type HomePiece,
} from './home';

function piece(
  id: string,
  overrides: Partial<HomePiece['data']> = {},
): HomePiece {
  return {
    id,
    data: {
      category: 'cups',
      availability: 'available',
      featured: false,
      mature: false,
      sortOrder: 1,
      images: [{ role: 'front', alt: id, src: { width: 1200, height: 800 } }],
      ...overrides,
    },
  };
}

const catalog: HomePiece[] = [
  piece('speckled-latte-mug', {
    category: 'mugs',
    featured: true,
    sortOrder: 1,
    images: [
      { role: 'front', alt: 'mug front', src: { width: 1200, height: 800 } },
      { role: 'lifestyle', alt: 'mug lifestyle', src: { width: 1200, height: 800 } },
    ],
  }),
  piece('umber-coffee-mug', {
    category: 'mugs',
    featured: true,
    sortOrder: 2,
  }),
  piece('olive-dip-mug', {
    category: 'mugs',
    availability: 'sold-out',
    featured: true,
    sortOrder: 3,
  }),
  piece('synthetic-mature-cup', {
    category: 'cups',
    featured: true,
    mature: true,
    sortOrder: 0,
  }),
  piece('honey-espresso-cup', {
    category: 'cups',
    availability: 'made-to-order',
    featured: true,
    sortOrder: 1,
  }),
  piece('salt-tea-cup', {
    category: 'cups',
    featured: true,
    sortOrder: 2,
  }),
  piece('pairs-demo-cup', {
    category: 'cups',
    featured: true,
    sortOrder: 4,
  }),
  piece('clay-tumbler', {
    category: 'cups',
    featured: false,
    sortOrder: 5,
  }),
  piece('sage-side-plate', {
    category: 'plates',
    featured: true,
    sortOrder: 2,
  }),
  piece('oat-stoneware-saucer', {
    category: 'plates',
    availability: 'sold-out',
    featured: true,
    sortOrder: 3,
  }),
];

describe('home piece selection', () => {
  it('keeps sold-out and mature pieces out of home slots', () => {
    expect(isHomeEligiblePiece(piece('olive-dip-mug', { availability: 'sold-out' }))).toBe(
      false,
    );
    expect(isHomeEligiblePiece(piece('synthetic-mature-cup', { mature: true }))).toBe(
      false,
    );
    expect(
      isHomeEligiblePiece(
        piece('honey-espresso-cup', { availability: 'made-to-order' }),
      ),
    ).toBe(true);
  });

  it('selects at most six featured available pieces and skips the mature fixture', () => {
    const selected = selectKilnPieces(catalog);
    expect(selected.map((entry) => entry.id)).toEqual([
      'honey-espresso-cup',
      'speckled-latte-mug',
      'sage-side-plate',
      'salt-tea-cup',
      'umber-coffee-mug',
      'pairs-demo-cup',
    ]);
    expect(selected).toHaveLength(6);
    expect(selected.every((entry) => entry.data.availability !== 'sold-out')).toBe(
      true,
    );
    expect(selected.some((entry) => entry.data.mature)).toBe(false);
  });

  it('lets the mature fixture qualify for kiln, hero, and cups card when mature pieces are not excluded', () => {
    const unfiltered = { excludeMature: false };
    expect(selectKilnPieces(catalog, unfiltered).map((entry) => entry.id)).toContain(
      'synthetic-mature-cup',
    );
    expect(selectHeroPiece(catalog, unfiltered)?.id).toBe('synthetic-mature-cup');
    expect(selectCollectionCardPiece(catalog, 'cups', unfiltered)?.id).toBe(
      'synthetic-mature-cup',
    );
  });

  it('picks a non-mature hero and collection-card pieces after the mature filter', () => {
    expect(selectHeroPiece(catalog)?.id).toBe('honey-espresso-cup');
    expect(selectCollectionCardPiece(catalog, 'mugs')?.id).toBe('speckled-latte-mug');
    expect(selectCollectionCardPiece(catalog, 'cups')?.id).toBe('honey-espresso-cup');
    expect(selectCollectionCardPiece(catalog, 'plates')?.id).toBe('sage-side-plate');
  });

  it('prefers a lifestyle image when the hero piece has one', () => {
    const speckled = catalog.find((entry) => entry.id === 'speckled-latte-mug');
    expect(pieceLifestyleImage(speckled?.data.images ?? [])?.alt).toBe(
      'mug lifestyle',
    );
  });
});

describe('home copy gates', () => {
  it('accepts the current home copy', () => {
    expect(() =>
      assertHomeCopy(currentHomeCopy(), { production: true }),
    ).not.toThrow();
  });

  it('fails production builds on a TODO placeholder', () => {
    const copy = {
      ...currentHomeCopy(),
      studioBody: HOME_TODO_PLACEHOLDER,
    };
    expect(findHomeTodoPlaceholders(copy)).toContain(HOME_TODO_PLACEHOLDER);
    expect(() => assertHomeCopy(copy, { production: false })).not.toThrow();
    expect(() => assertHomeCopy(copy, { production: true })).toThrow(
      /TODO placeholder/,
    );
  });
});
