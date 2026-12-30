import { describe, expect, it } from 'vitest';
import {
  STUDIO_CARE_COLUMNS,
  STUDIO_CARE_HEADING,
  STUDIO_CARE_LISTING_SENTENCE,
  STUDIO_DOCUMENT_TITLE,
  STUDIO_FORBIDDEN_CARE_PHRASES,
  STUDIO_HEADING,
  STUDIO_HERO_IMAGE_ALT,
  STUDIO_HERO_IMAGE_FILE,
  STUDIO_LEDE,
  STUDIO_NARRATIVE,
  STUDIO_PAGE_PATH,
  studioCopyFields,
} from './studio';

describe('studio page copy', () => {
  it('uses the Studio & Care route, heading, and ceramics lede', () => {
    expect(STUDIO_PAGE_PATH).toBe('/studio-and-care/');
    expect(STUDIO_HEADING).toBe('Studio & care');
    expect(STUDIO_DOCUMENT_TITLE).toBe('Studio & care · Karaft Art');
    expect(STUDIO_LEDE).toBe(
      'How our ceramics take shape and how to look\u00A0after the pieces you bring home.',
    );
    expect(studioCopyFields().join('\n').toLowerCase()).not.toContain('stoneware');
  });

  it('keeps two narrative columns and three care columns', () => {
    expect(STUDIO_NARRATIVE.map((column) => column.heading)).toEqual([
      'From the wheel to the kiln',
      'Clay & glaze',
    ]);
    expect(STUDIO_CARE_HEADING).toBe('Caring for ceramics');
    expect(STUDIO_CARE_COLUMNS).toHaveLength(3);
    expect(STUDIO_NARRATIVE[1]?.paragraphs).toContain(
      STUDIO_CARE_LISTING_SENTENCE,
    );
    expect(STUDIO_CARE_LISTING_SENTENCE).toBe(
      "Check the piece's Etsy page for any care details provided for that piece.",
    );
    expect(STUDIO_NARRATIVE[1]?.paragraphs[0]).toBe(
      "Check each piece's specifications for the available details about its clay, firing and glaze.",
    );
    expect(STUDIO_NARRATIVE[0]?.paragraphs[1]).toBe(
      'Each piece takes shape in stages: throwing, drying, trimming, glazing and firing. Wheel marks and glaze movement remain visible in the finished piece.',
    );
    expect(STUDIO_CARE_COLUMNS[0]?.body).toBe(
      'Let a hot piece cool before rinsing. A soft sponge and warm, soapy water are sufficient for routine hand washing.',
    );
  });

  it('keeps studio copy free of unverified food-contact and appliance-care wording', () => {
    const copy = studioCopyFields().join('\n').toLowerCase();
    for (const phrase of STUDIO_FORBIDDEN_CARE_PHRASES) {
      expect(copy, phrase).not.toContain(phrase);
    }
  });

  it('marks the hero image as a replaceable placeholder', () => {
    expect(STUDIO_HERO_IMAGE_FILE).toBe(
      'src/assets/studio/studio-hero-placeholder.png',
    );
    expect(STUDIO_HERO_IMAGE_ALT.toLowerCase()).toContain('placeholder');
  });
});
