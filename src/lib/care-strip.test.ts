import { describe, expect, it } from 'vitest';
import { careStripItems } from './care-strip';

const verifiedCare = {
  foodSafe: true,
  leadFree: true,
  microwaveSafe: true,
  dishwasherSafe: false,
};

describe('careStripItems', () => {
  it('returns no items when care is unverified, even if flags are true', () => {
    expect(
      careStripItems({
        careVerified: false,
        care: verifiedCare,
      }),
    ).toEqual([]);
  });

  it('renders only verified true flags plus the handmade origin line', () => {
    expect(
      careStripItems({
        careVerified: true,
        care: verifiedCare,
      }),
    ).toEqual([
      { id: 'foodSafe', label: 'Food safe' },
      { id: 'microwaveSafe', label: 'Microwave safe' },
      { id: 'handmade', label: 'Handmade in Izmir, Turkey' },
    ]);
  });
});
