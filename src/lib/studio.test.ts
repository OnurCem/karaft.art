import { describe, expect, it } from 'vitest';
import {
  STUDIO_CARE_COLUMNS,
  STUDIO_CARE_HEADING,
  STUDIO_DOCUMENT_TITLE,
  STUDIO_HEADING,
  STUDIO_HERO_IMAGE_ALT,
  STUDIO_HERO_IMAGE_FILE,
  STUDIO_LEDE,
  STUDIO_NARRATIVE,
  STUDIO_PAGE_PATH,
} from './studio';

describe('studio page copy', () => {
  it('uses the Studio & Care route, heading, and design-board lede', () => {
    expect(STUDIO_PAGE_PATH).toBe('/studio-and-care/');
    expect(STUDIO_HEADING).toBe('Studio & care');
    expect(STUDIO_DOCUMENT_TITLE).toBe('Studio & care — Karaft Art');
    expect(STUDIO_LEDE).toBe(
      'How our stoneware takes shape and how to look after the pieces you bring home.',
    );
  });

  it('keeps the two narrative columns and three care columns from PDF p.9', () => {
    expect(STUDIO_NARRATIVE.map((column) => column.heading)).toEqual([
      'From the wheel to the kiln',
      'Clay, glaze & food contact',
    ]);
    expect(STUDIO_CARE_HEADING).toBe('Caring for stoneware');
    expect(STUDIO_CARE_COLUMNS.map((column) => column.heading)).toEqual([
      'Dishwasher',
      'Microwave',
      'Everyday care',
    ]);
  });

  it('asks visitors to check the specific piece instead of making blanket care claims', () => {
    const careText = STUDIO_CARE_COLUMNS.map((column) => column.body).join(' ');
    expect(careText).toMatch(/Check whether your piece is dishwasher safe/);
    expect(careText).toMatch(/Microwave only when approved for the piece/);
    expect(careText).not.toMatch(/all (pieces|mugs|stoneware) are/i);
    expect(STUDIO_NARRATIVE[1]?.paragraphs.join(' ')).toMatch(
      /Check the specific piece/,
    );
  });

  it('marks the hero image as a replaceable placeholder', () => {
    expect(STUDIO_HERO_IMAGE_FILE).toBe(
      'src/assets/studio/studio-hero-placeholder.png',
    );
    expect(STUDIO_HERO_IMAGE_ALT.toLowerCase()).toContain('placeholder');
  });
});
