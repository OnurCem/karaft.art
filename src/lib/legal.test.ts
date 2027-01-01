import { describe, expect, it } from 'vitest';
import {
  CONTACT_EMAIL_PLACEHOLDER,
  HOSTING_PROVIDER_PLACEHOLDER,
  LEGAL_NAME_PLACEHOLDER,
  assertLegalPage,
  findLegalPendingPlaceholders,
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

describe('legal pending placeholders', () => {
  it('finds the known placeholders and altered bracketed PENDING variants', () => {
    expect(
      findLegalPendingPlaceholders(
        `Contact ${CONTACT_EMAIL_PLACEHOLDER} and ${LEGAL_NAME_PLACEHOLDER}`,
      ),
    ).toEqual([CONTACT_EMAIL_PLACEHOLDER, LEGAL_NAME_PLACEHOLDER]);
    expect(findLegalPendingPlaceholders('Write to [contact email pending].')).toEqual(
      ['[contact email pending]'],
    );
    expect(findLegalPendingPlaceholders('Name: [Legal Name Pending]')).toEqual([
      '[Legal Name Pending]',
    ]);
    expect(findLegalPendingPlaceholders('Ready for launch.')).toEqual([]);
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

  it('lets CI and preview builds pass with pending approval and placeholders', () => {
    expect(() =>
      assertLegalPage(
        {
          ...filledPage,
          approval: 'pending',
          body: `Contact: ${CONTACT_EMAIL_PLACEHOLDER}. Provider: ${LEGAL_NAME_PLACEHOLDER}.`,
        },
        { production: false },
      ),
    ).not.toThrow();
  });

  it('passes a production build when the copy is approved and no placeholders remain', () => {
    expect(() =>
      assertLegalPage(filledPage, { production: true }),
    ).not.toThrow();
  });

  it('fails production builds on pending approval', () => {
    expect(() =>
      assertLegalPage(
        { ...filledPage, approval: 'pending' },
        { production: true },
      ),
    ).toThrow(/not approved for production/);
  });

  it('fails production builds on the contact placeholder', () => {
    expect(() =>
      assertLegalPage(
        {
          ...filledPage,
          body: `Contact: ${CONTACT_EMAIL_PLACEHOLDER}`,
        },
        { production: true },
      ),
    ).toThrow(/pending placeholder/);
  });

  it('fails production builds on the legal-name placeholder', () => {
    expect(() =>
      assertLegalPage(
        {
          ...filledPage,
          body: `Provider: ${LEGAL_NAME_PLACEHOLDER}`,
        },
        { production: true },
      ),
    ).toThrow(/LEGAL NAME PENDING/);
  });

  it('fails production builds on the hosting-provider placeholder', () => {
    expect(() =>
      assertLegalPage(
        {
          ...filledPage,
          body: `Hosting provider: ${HOSTING_PROVIDER_PLACEHOLDER}`,
        },
        { production: true },
      ),
    ).toThrow(/HOSTING PROVIDER PENDING/);
  });

  it('fails production builds on altered bracketed PENDING variants', () => {
    expect(() =>
      assertLegalPage(
        {
          ...filledPage,
          body: 'Contact: [contact email pending]',
        },
        { production: true },
      ),
    ).toThrow(/contact email pending/i);
    expect(() =>
      assertLegalPage(
        {
          ...filledPage,
          body: 'Provider: [legal-name pending]',
        },
        { production: true },
      ),
    ).toThrow(/legal-name pending/i);
  });

  it('shows the draft notice until the copy is approved and placeholders are gone', () => {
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
    expect(
      shouldShowLegalDraftNotice({
        ...filledPage,
        body: LEGAL_NAME_PLACEHOLDER,
      }),
    ).toBe(true);
    expect(
      shouldShowLegalDraftNotice({
        ...filledPage,
        body: HOSTING_PROVIDER_PLACEHOLDER,
      }),
    ).toBe(true);
    expect(shouldShowLegalDraftNotice(filledPage)).toBe(false);
  });
});
