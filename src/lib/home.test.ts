import { describe, expect, it } from 'vitest';
import {
  HOME_TODO_PLACEHOLDER,
  assertHomeCopy,
  currentHomeCopy,
  findHomeTodoPlaceholders,
  isHomeEligiblePiece,
  pieceLifestyleImage,
  resolveHomeCatalog,
  selectCollectionCardPiece,
  selectCollectionCardSlot,
  selectHeroPiece,
  selectHeroSlot,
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

  it('falls back to a catalog piece and hides the kiln when every featured piece is sold out', () => {
    const soldOutFeatured = catalog.map((entry) =>
      entry.data.featured
        ? {
            ...entry,
            data: { ...entry.data, availability: 'sold-out' as const },
          }
        : entry,
    );

    const resolved = resolveHomeCatalog(soldOutFeatured);
    expect(resolved.kilnPieces).toEqual([]);
    expect(resolved.hero).toEqual({
      kind: 'catalog',
      piece: soldOutFeatured.find((entry) => entry.id === 'clay-tumbler'),
    });
    expect(resolved.hero.kind === 'catalog' && resolved.hero.piece.data.mature).toBe(
      false,
    );
    expect(resolved.warnings.some((warning) => /fell back to catalog piece/.test(warning))).toBe(
      true,
    );
    expect(resolved.warnings.some((warning) => /Fresh from the kiln/.test(warning))).toBe(
      true,
    );
  });

  it('uses a neutral hero and hides the kiln when no eligible piece remains', () => {
    const matureOrSoldOut = catalog.map((entry) => ({
      ...entry,
      data: {
        ...entry.data,
        availability: 'sold-out' as const,
        mature: entry.id === 'synthetic-mature-cup' ? true : entry.data.mature,
      },
    }));

    const resolved = resolveHomeCatalog(matureOrSoldOut);
    expect(resolved.hero).toEqual({ kind: 'neutral' });
    expect(resolved.kilnPieces).toEqual([]);
    expect(resolved.warnings.some((warning) => /neutral brand frame/.test(warning))).toBe(
      true,
    );
  });

  it('uses a sold-out non-mature image when a category has no available piece', () => {
    const platesSoldOut = catalog.map((entry) =>
      entry.data.category === 'plates'
        ? {
            ...entry,
            data: { ...entry.data, availability: 'sold-out' as const },
          }
        : entry,
    );

    const slot = selectCollectionCardSlot(platesSoldOut, 'plates');
    expect(slot.kind).toBe('sold-out');
    if (slot.kind === 'sold-out') {
      expect(slot.piece.id).toBe('sage-side-plate');
      expect(slot.piece.data.mature).toBe(false);
    }

    const resolved = resolveHomeCatalog(platesSoldOut);
    expect(
      resolved.warnings.some((warning) =>
        /plates" fell back to sold-out piece "sage-side-plate"/.test(warning),
      ),
    ).toBe(true);
  });

  it('uses a neutral collection card when a category has no non-mature image', () => {
    const matureOnlyPlates = [
      ...catalog.filter((entry) => entry.data.category !== 'plates'),
      piece('synthetic-mature-plate', {
        category: 'plates',
        mature: true,
        featured: true,
        sortOrder: 0,
      }),
    ];

    expect(selectCollectionCardSlot(matureOnlyPlates, 'plates')).toEqual({
      kind: 'neutral',
    });
    const resolved = resolveHomeCatalog(matureOnlyPlates);
    expect(resolved.collectionCards.plates).toEqual({ kind: 'neutral' });
    expect(
      resolved.warnings.some((warning) =>
        /plates" used the neutral frame/.test(warning),
      ),
    ).toBe(true);
  });

  it('never leaks a mature piece through hero, kiln, or collection-card fallbacks', () => {
    const matureOnly = [
      piece('synthetic-mature-cup', {
        category: 'cups',
        featured: true,
        mature: true,
        sortOrder: 0,
      }),
      piece('synthetic-mature-sold-out-mug', {
        category: 'mugs',
        availability: 'sold-out',
        featured: true,
        mature: true,
        sortOrder: 0,
      }),
    ];

    const resolved = resolveHomeCatalog(matureOnly);
    expect(resolved.hero).toEqual({ kind: 'neutral' });
    expect(resolved.kilnPieces).toEqual([]);
    expect(resolved.collectionCards.mugs).toEqual({ kind: 'neutral' });
    expect(resolved.collectionCards.cups).toEqual({ kind: 'neutral' });
    expect(resolved.collectionCards.plates).toEqual({ kind: 'neutral' });
    expect(selectHeroSlot(matureOnly)).toEqual({ kind: 'neutral' });
    expect(JSON.stringify(resolved)).not.toContain('synthetic-mature');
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
