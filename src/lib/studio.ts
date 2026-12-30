export const STUDIO_PAGE_PATH = '/studio-and-care/';

export const STUDIO_DOCUMENT_TITLE = 'Studio & care — Karaft Art';

export const STUDIO_META_DESCRIPTION =
  'How our stoneware takes shape and how to look after the pieces you bring home.';

export const STUDIO_BREADCRUMB = 'Studio & Care';

export const STUDIO_EYEBROW = 'IZMIR, TURKEY';

export const STUDIO_HEADING = 'Studio & care';

export const STUDIO_LEDE = STUDIO_META_DESCRIPTION;

/**
 * Swap this file when Onur supplies the Studio & Care hero photograph.
 * Keep the 3:2 `.media-frame`; non-3:2 photos stay contained and centered.
 */
export const STUDIO_HERO_IMAGE_FILE = 'src/assets/studio/studio-hero-placeholder.png';

export const STUDIO_HERO_IMAGE_ALT =
  'Placeholder studio photograph. Karaft Art will replace this frame with a photo of throwing on the wheel.';

export const STUDIO_NARRATIVE = [
  {
    id: 'wheel-to-kiln',
    heading: 'From the wheel to the kiln',
    paragraphs: [
      'Karaft Art is a stoneware studio in Izmir, Turkey. On the wheel, a single form can become a coffee mug, a handleless cup, or a plate with a low, gently lifted rim.',
      'Each piece takes shape in stages: throwing, drying, trimming, glazing and firing. Wheel marks and glaze movement remain visible in the finished piece.',
    ],
  },
  {
    id: 'clay-glaze-food',
    heading: 'Clay, glaze & food contact',
    paragraphs: [
      'Stoneware clay and glaze are chosen together for each piece. The product specifications name the clay body, firing temperature and glaze, and the listing identifies surfaces confirmed for food contact.',
      'Check the specific piece when you have a question about food-safe finishes, especially if two complementary pieces use different glazes.',
    ],
  },
] as const;

export const STUDIO_CARE_HEADING = 'Caring for stoneware';

/**
 * Instructional care notes from PDF p.9 and p.10. Each column tells the
 * visitor to check the specific piece. These are not blanket product claims.
 */
export const STUDIO_CARE_COLUMNS = [
  {
    id: 'dishwasher',
    heading: 'Dishwasher',
    body: 'Check whether your piece is dishwasher safe. If it is, give the pieces room so rims and handles do not touch.',
  },
  {
    id: 'microwave',
    heading: 'Microwave',
    body: 'Microwave only when approved for the piece. Avoid taking stoneware straight from the refrigerator into a hot appliance.',
  },
  {
    id: 'everyday',
    heading: 'Everyday care',
    body: 'Let a hot piece cool before rinsing. A soft sponge and warm, soapy water are sufficient for routine hand washing.',
  },
] as const;

export type StudioCareColumnId = (typeof STUDIO_CARE_COLUMNS)[number]['id'];
