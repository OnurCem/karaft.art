export const STUDIO_PAGE_PATH = '/studio-and-care/';

export const STUDIO_DOCUMENT_TITLE = 'Studio & care · Karaft Art';

export const STUDIO_META_DESCRIPTION =
  'How our ceramics take shape and how to look after the pieces you bring home.';

export const STUDIO_BREADCRUMB = 'Studio & Care';

export const STUDIO_EYEBROW = 'IZMIR, TURKEY';

export const STUDIO_HEADING = 'Studio & care';

/** Hero intro keeps “look after” together with a non-breaking space. */
export const STUDIO_LEDE =
  'How our ceramics take shape and how to look\u00A0after the pieces you bring home.';

/**
 * Swap this file when Onur supplies the Studio & Care hero photograph.
 * Keep the 3:2 `.media-frame`; non-3:2 photos stay contained and centered.
 */
export const STUDIO_HERO_IMAGE_FILE = 'src/assets/studio/studio-hero-placeholder.png';

export const STUDIO_HERO_IMAGE_ALT =
  'Placeholder studio photograph. Karaft Art will replace this frame with a photo of throwing on the wheel.';

/** Exact listing-care sentence required for the Studio & Care page. */
export const STUDIO_CARE_LISTING_SENTENCE =
  "Check the piece's Etsy page for any care details provided for that piece.";

export const STUDIO_NARRATIVE = [
  {
    id: 'wheel-to-kiln',
    heading: 'From the wheel to the kiln',
    paragraphs: [
      'Karaft Art is a ceramics studio in Izmir, Turkey. On the wheel, a single form can become a coffee mug, a handleless cup, or a plate with a low, gently lifted rim.',
      'Each piece takes shape in stages: throwing, drying, trimming, glazing and firing. Wheel marks and glaze movement remain visible in the finished piece.',
    ],
  },
  {
    id: 'clay-glaze',
    heading: 'Clay & glaze',
    paragraphs: [
      "Check each piece's specifications for the available details about its clay, firing and glaze.",
      STUDIO_CARE_LISTING_SENTENCE,
    ],
  },
] as const;

export const STUDIO_CARE_HEADING = 'Caring for ceramics';

/**
 * The Studio & Care page is static and does not read piece care flags.
 * Column copy therefore stays free of food-contact, dishwasher and microwave
 * wording. Piece pages render those claims only from verified care data.
 */
export const STUDIO_CARE_COLUMNS = [
  {
    id: 'everyday',
    heading: 'Everyday care',
    body: 'Let a hot piece cool before rinsing. A soft sponge and warm, soapy water are sufficient for routine hand washing.',
  },
  {
    id: 'cooling',
    heading: 'Cooling',
    body: 'Let a warm piece cool before rinsing or washing, and avoid sudden temperature changes.',
  },
  {
    id: 'listing',
    heading: 'The listing',
    body: STUDIO_CARE_LISTING_SENTENCE,
  },
] as const;

export type StudioCareColumnId = (typeof STUDIO_CARE_COLUMNS)[number]['id'];

export const STUDIO_FORBIDDEN_CARE_PHRASES = [
  'food contact',
  'food-safe',
  'food safe',
  'foodsafe',
  'dishwasher',
  'microwave',
  'lead-free',
  'lead free',
  'oven safe',
  'freezer safe',
  'non-toxic',
  'warranty',
  'guarantee',
  'free returns',
] as const;

export function studioCopyFields(): string[] {
  return [
    STUDIO_DOCUMENT_TITLE,
    STUDIO_META_DESCRIPTION,
    STUDIO_LEDE,
    STUDIO_HERO_IMAGE_ALT,
    STUDIO_CARE_LISTING_SENTENCE,
    ...STUDIO_NARRATIVE.flatMap((column) => [
      column.heading,
      ...column.paragraphs,
    ]),
    STUDIO_CARE_HEADING,
    ...STUDIO_CARE_COLUMNS.flatMap((column) => [column.heading, column.body]),
  ];
}
