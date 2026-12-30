import { describe, expect, it } from 'vitest';
import {
  collectionBrowseLabel,
  collectionBrowsePath,
  selectPairsWith,
  type PairPiece,
} from './pairs-with';

function piece(
  id: string,
  overrides: Partial<PairPiece['data']> = {},
): PairPiece {
  return {
    id,
    data: {
      category: 'cups',
      availability: 'available',
      mature: false,
      sortOrder: 0,
      pairsWith: [],
      ...overrides,
    },
  };
}

describe('selectPairsWith', () => {
  it('skips a sold-out listed pair and tops up from the same category', () => {
    const current = piece('pairs-demo-cup', {
      sortOrder: 4,
      pairsWith: ['salt-tea-cup', 'oat-stoneware-saucer', 'honey-espresso-cup'],
    });
    const catalog = [
      current,
      piece('salt-tea-cup', { sortOrder: 2 }),
      piece('honey-espresso-cup', {
        availability: 'made-to-order',
        sortOrder: 1,
      }),
      piece('oat-stoneware-saucer', {
        category: 'plates',
        availability: 'sold-out',
        sortOrder: 3,
      }),
      piece('clay-tumbler', { sortOrder: 5 }),
      piece('synthetic-mature-cup', { mature: true, sortOrder: 3 }),
      piece('speckled-latte-mug', { category: 'mugs', sortOrder: 1 }),
    ];

    const selected = selectPairsWith(current, catalog);

    expect(selected.map((entry) => entry.id)).toEqual([
      'salt-tea-cup',
      'honey-espresso-cup',
      'clay-tumbler',
    ]);
    expect(selected.every((entry) => entry.data.availability !== 'sold-out')).toBe(
      true,
    );
    expect(selected.every((entry) => entry.data.category === 'cups')).toBe(true);
    expect(selected.some((entry) => entry.data.mature)).toBe(false);
    expect(selected.map((entry) => entry.id)).not.toContain('pairs-demo-cup');
    expect(selected.map((entry) => entry.id)).not.toContain(
      'synthetic-mature-cup',
    );
  });

  it('returns no pairs when pairsWith is empty, even if the category has top-ups', () => {
    const current = piece('clay-tumbler', {
      pairsWith: [],
      sortOrder: 5,
    });
    const catalog = [
      current,
      piece('salt-tea-cup', { sortOrder: 2 }),
      piece('honey-espresso-cup', { sortOrder: 1 }),
    ];

    expect(selectPairsWith(current, catalog)).toEqual([]);
  });

  it('keeps an explicitly listed mature pair and skips duplicate slugs', () => {
    const current = piece('pairs-demo-cup', {
      pairsWith: [
        'synthetic-mature-cup',
        'salt-tea-cup',
        'salt-tea-cup',
        'honey-espresso-cup',
      ],
    });
    const catalog = [
      current,
      piece('synthetic-mature-cup', { mature: true, sortOrder: 3 }),
      piece('salt-tea-cup', { sortOrder: 2 }),
      piece('honey-espresso-cup', { sortOrder: 1 }),
    ];

    expect(selectPairsWith(current, catalog).map((entry) => entry.id)).toEqual([
      'synthetic-mature-cup',
      'salt-tea-cup',
      'honey-espresso-cup',
    ]);
  });

  it('never tops up with the current piece or a sold-out piece', () => {
    const current = piece('salt-tea-cup', {
      pairsWith: ['missing-piece', 'salt-tea-cup', 'olive-dip-mug'],
    });
    const catalog = [
      current,
      piece('olive-dip-mug', {
        category: 'mugs',
        availability: 'sold-out',
      }),
      piece('honey-espresso-cup', { sortOrder: 1 }),
      piece('clay-tumbler', { sortOrder: 5 }),
    ];

    expect(selectPairsWith(current, catalog).map((entry) => entry.id)).toEqual([
      'honey-espresso-cup',
      'clay-tumbler',
    ]);
  });

  it('builds the category browse path and label', () => {
    expect(collectionBrowsePath('cups')).toBe('/cups/');
    expect(collectionBrowseLabel('mugs')).toBe('Browse all mugs →');
  });
});
