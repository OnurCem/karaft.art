import { ETSY_TRADEMARK_NOTICE } from './site';
import type { LegalApprovalStatus, LegalSlug } from './schemas/legal';

/** Clearly marked placeholder until the owner supplies a contact address (C-05). */
export const CONTACT_EMAIL_PLACEHOLDER = '[CONTACT EMAIL PENDING]';

export const LEGAL_DRAFT_NOTICE = 'Draft — pending approval';

export const LEGAL_PAGE_META: Record<
  LegalSlug,
  {
    path: `/${LegalSlug}/`;
    breadcrumb: string;
    otherSlug: LegalSlug;
    otherHref: `/${LegalSlug}/`;
    otherLabel: string;
  }
> = {
  terms: {
    path: '/terms/',
    breadcrumb: 'Terms',
    otherSlug: 'privacy',
    otherHref: '/privacy/',
    otherLabel: 'Read the privacy policy →',
  },
  privacy: {
    path: '/privacy/',
    breadcrumb: 'Privacy',
    otherSlug: 'terms',
    otherHref: '/terms/',
    otherLabel: 'Read the terms of use →',
  },
};

export interface LegalPageInput {
  slug: string;
  body: string | undefined;
  lastUpdated: string | undefined;
  approval: LegalApprovalStatus | undefined;
}

export interface LegalAssertOptions {
  /** When true, pending approval and the contact placeholder fail the build. */
  production: boolean;
}

/**
 * Launch builds set `KARAFT_PRODUCTION=true` or `PROD=true`.
 * CI and local `npm run build` leave those unset so draft legal pages can be previewed.
 * Astro sets `NODE_ENV=production` during `astro build`, so that value is not used here.
 */
export function isKaraftProductionBuild(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  const flag = env.KARAFT_PRODUCTION ?? env.PROD;
  return flag === 'true' || flag === '1';
}

export function formatLegalDate(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Legal last-updated date is invalid: ${isoDate}`);
  }

  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export function legalBodyIsEmpty(body: string | undefined): boolean {
  return (body ?? '').trim().length === 0;
}

export function legalHasContactPlaceholder(body: string | undefined): boolean {
  return (body ?? '').includes(CONTACT_EMAIL_PLACEHOLDER);
}

export function shouldShowLegalDraftNotice(input: LegalPageInput): boolean {
  return (
    input.approval !== 'approved' || legalHasContactPlaceholder(input.body)
  );
}

/**
 * Empty content and a missing last-updated date always fail the build.
 * Production builds also fail on unapproved copy or the contact placeholder.
 */
export function assertLegalPage(
  input: LegalPageInput,
  options: LegalAssertOptions,
): void {
  const label = input.slug || 'legal page';

  if (legalBodyIsEmpty(input.body)) {
    throw new Error(`Legal page "${label}" has empty content.`);
  }

  if (!input.lastUpdated || input.lastUpdated.trim().length === 0) {
    throw new Error(`Legal page "${label}" is missing a last-updated date.`);
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.lastUpdated)) {
    throw new Error(
      `Legal page "${label}" has an invalid last-updated date: ${input.lastUpdated}`,
    );
  }

  if (!options.production) {
    return;
  }

  if (input.approval !== 'approved') {
    throw new Error(
      `Legal page "${label}" is not approved for production (approval: ${input.approval ?? 'missing'}).`,
    );
  }

  if (legalHasContactPlaceholder(input.body)) {
    throw new Error(
      `Legal page "${label}" still contains the contact placeholder ${CONTACT_EMAIL_PLACEHOLDER}.`,
    );
  }
}

export function assertLegalPages(
  pages: readonly LegalPageInput[],
  options: LegalAssertOptions,
): void {
  if (pages.length === 0) {
    throw new Error('No legal pages were provided.');
  }

  for (const page of pages) {
    assertLegalPage(page, options);
  }
}

export { ETSY_TRADEMARK_NOTICE };
