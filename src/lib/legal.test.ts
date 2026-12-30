import { describe, expect, it } from 'vitest';
import {
  CONTACT_EMAIL_PLACEHOLDER,
  assertLegalPage,
  formatLegalDate,
  isKaraftProductionBuild,
  shouldShowLegalDraftNotice,
} from './legal';

const filledPage = {
  slug: 'terms',
  body: 'Karaft Art is a handmade ceramics studio in Izmir, Turkey.',
  lastUpdated: '2026-12-30',
  approval: 'approved' as const,
};

describe('legal page dates', () => {
  it('formats the last-updated date in plain English', () => {
    expect(formatLegalDate('2026-12-30')).toBe('30 December 2026');
  });
});

describe('legal production flag', () => {
  it('treats KARAFT_PRODUCTION and PROD as launch builds', () => {
    expect(isKaraftProductionBuild({})).toBe(false);
    expect(isKaraftProductionBuild({ NODE_ENV: 'production' })).toBe(false);
    expect(isKaraftProductionBuild({ KARAFT_PRODUCTION: 'true' })).toBe(true);
    expect(isKaraftProductionBuild({ PROD: '1' })).toBe(true);
  });
});

describe('legal page build gates', () => {
  it('always fails on empty content or a missing last-updated date', () => {
    expect(() =>
      assertLegalPage({ ...filledPage, body: '   ' }, { production: false }),
    ).toThrow(/empty content/);
    expect(() =>
      assertLegalPage(
        { ...filledPage, lastUpdated: undefined },
        { production: false },
      ),
    ).toThrow(/missing a last-updated date/);
  });

  it('lets CI and preview builds pass with pending approval and the contact placeholder', () => {
    expect(() =>
      assertLegalPage(
        {
          ...filledPage,
          approval: 'pending',
          body: `Contact: ${CONTACT_EMAIL_PLACEHOLDER}`,
        },
        { production: false },
      ),
    ).not.toThrow();
  });

  it('fails production builds on pending approval or the contact placeholder', () => {
    expect(() =>
      assertLegalPage(
        { ...filledPage, approval: 'pending' },
        { production: true },
      ),
    ).toThrow(/not approved for production/);
    expect(() =>
      assertLegalPage(
        {
          ...filledPage,
          body: `Contact: ${CONTACT_EMAIL_PLACEHOLDER}`,
        },
        { production: true },
      ),
    ).toThrow(/contact placeholder/);
  });

  it('shows the draft notice until the copy is approved and the placeholder is gone', () => {
    expect(
      shouldShowLegalDraftNotice({
        ...filledPage,
        approval: 'pending',
      }),
    ).toBe(true);
    expect(
      shouldShowLegalDraftNotice({
        ...filledPage,
        body: CONTACT_EMAIL_PLACEHOLDER,
      }),
    ).toBe(true);
    expect(shouldShowLegalDraftNotice(filledPage)).toBe(false);
  });
});
