export const CARE_STRIP_ITEM_IDS = [
  'foodSafe',
  'microwaveSafe',
  'dishwasherSafe',
  'handmade',
] as const;

export type CareStripItemId = (typeof CARE_STRIP_ITEM_IDS)[number];

export interface CareStripItem {
  id: CareStripItemId;
  label: string;
}

export interface CareStripSource {
  careVerified: boolean;
  care: {
    foodSafe: boolean;
    leadFree: boolean;
    microwaveSafe: boolean;
    dishwasherSafe: boolean;
  };
}

const CARE_STRIP_LABELS: Record<CareStripItemId, string> = {
  foodSafe: 'Food safe',
  microwaveSafe: 'Microwave safe',
  dishwasherSafe: 'Dishwasher friendly',
  handmade: 'Handmade in Izmir, Turkey',
};

/**
 * Care flags and care wording render only when `careVerified` is true (ADR 0002).
 * Only flags that are verified true appear. Handmade origin is studio copy, not a
 * glaze claim, and is included whenever the strip itself renders.
 */
export function careStripItems(piece: CareStripSource): CareStripItem[] {
  if (!piece.careVerified) {
    return [];
  }

  const items: CareStripItem[] = [];
  if (piece.care.foodSafe) {
    items.push({ id: 'foodSafe', label: CARE_STRIP_LABELS.foodSafe });
  }
  if (piece.care.microwaveSafe) {
    items.push({ id: 'microwaveSafe', label: CARE_STRIP_LABELS.microwaveSafe });
  }
  if (piece.care.dishwasherSafe) {
    items.push({
      id: 'dishwasherSafe',
      label: CARE_STRIP_LABELS.dishwasherSafe,
    });
  }
  items.push({ id: 'handmade', label: CARE_STRIP_LABELS.handmade });
  return items;
}
