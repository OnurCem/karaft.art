import type { z } from 'astro/zod';
import { isKaraftProductionBuild, PENDING_PLACEHOLDER_PATTERN } from './legal';
import type { PieceAvailability } from './loaders/availability';
import type { CollectionReviewStatus } from './schemas/collection';
import { COLLECTION_SLUGS, collectionSlugSchema } from './schemas/ids';

export type CollectionSlug = z.infer<typeof collectionSlugSchema>;

export const COLLECTION_TODO_PLACEHOLDER = '[TODO: collection copy pending]';

export const COLLECTION_PAGE_META: Record<
  CollectionSlug,
  {
    path: `/${CollectionSlug}/`;
    breadcrumb: string;
    nav: CollectionSlug;
  }
> = {
  mugs: { path: '/mugs/', breadcrumb: 'Mugs', nav: 'mugs' },
  cups: { path: '/cups/', breadcrumb: 'Cups', nav: 'cups' },
  plates: { path: '/plates/', breadcrumb: 'Plates', nav: 'plates' },
};

export interface CollectionPiece {
  id: string;
  data: {
    availability: PieceAvailability;
    sortOrder: number;
  };
}

export interface CollectionCopyInput {
  slug: string;
  title: string | undefined;
  intro: string | undefined;
  faqHeading: string | undefined;
  buyingGuide:
    | {
        eyebrow?: string;
        heading: string;
        sections: { title: string; body: string }[];
      }
    | undefined;
  faqs: { question: string; answer: string }[] | undefined;
  reviewStatus?: CollectionReviewStatus;
  body?: string;
}

export interface CollectionCopyAssertOptions {
  production: boolean;
}

function isSoldOut(availability: PieceAvailability): boolean {
  return availability === 'sold-out';
}

function compareCollectionPieces(left: CollectionPiece, right: CollectionPiece): number {
  const leftSold = isSoldOut(left.data.availability) ? 1 : 0;
  const rightSold = isSoldOut(right.data.availability) ? 1 : 0;
  if (leftSold !== rightSold) {
    return leftSold - rightSold;
  }
  if (left.data.sortOrder !== right.data.sortOrder) {
    return left.data.sortOrder - right.data.sortOrder;
  }
  return left.id.localeCompare(right.id);
}

/**
 * Collection grids show every available piece first, then sold-out pieces.
 * Made-to-order stays with the available group. Each group follows `sortOrder`
 * (ADR 0003). The count includes both groups.
 */
export function sortCollectionPieces<T extends CollectionPiece>(
  pieces: readonly T[],
): T[] {
  return [...pieces].sort(compareCollectionPieces);
}

export function pieceCountLabel(count: number): string {
  return count === 1 ? '1 piece' : `${count} pieces`;
}

export function collectionDocumentTitle(title: string): string {
  return `${title} — Karaft Art`;
}

export function collectionFaqHeading(
  slug: CollectionSlug,
  faqHeading: string | undefined,
): string {
  if (faqHeading && faqHeading.trim().length > 0) {
    return faqHeading;
  }
  return `${COLLECTION_PAGE_META[slug].breadcrumb} FAQ`;
}

export function collectionCopyFields(input: CollectionCopyInput): string[] {
  const fields = [
    input.title ?? '',
    input.intro ?? '',
    input.faqHeading ?? '',
    input.buyingGuide?.eyebrow ?? '',
    input.buyingGuide?.heading ?? '',
    input.body ?? '',
  ];

  for (const section of input.buyingGuide?.sections ?? []) {
    fields.push(section.title, section.body);
  }
  for (const faq of input.faqs ?? []) {
    fields.push(faq.question, faq.answer);
  }

  return fields;
}

export function findCollectionTodoPlaceholders(input: CollectionCopyInput): string[] {
  const found = new Set<string>();
  for (const field of collectionCopyFields(input)) {
    if (field.includes(COLLECTION_TODO_PLACEHOLDER)) {
      found.add(COLLECTION_TODO_PLACEHOLDER);
    }
    for (const match of field.matchAll(PENDING_PLACEHOLDER_PATTERN)) {
      found.add(match[0]);
    }
    if (/\bTODO\b/i.test(field)) {
      found.add('TODO');
    }
  }
  return [...found];
}

export function collectionCopyIsMissing(input: CollectionCopyInput): boolean {
  if (!input.title?.trim() || !input.intro?.trim()) {
    return true;
  }
  if (!input.buyingGuide?.heading.trim()) {
    return true;
  }
  if ((input.buyingGuide?.sections.length ?? 0) !== 5) {
    return true;
  }
  if (
    input.buyingGuide?.sections.some(
      (section) => !section.title.trim() || !section.body.trim(),
    )
  ) {
    return true;
  }
  const faqCount = input.faqs?.length ?? 0;
  if (faqCount < 4 || faqCount > 5) {
    return true;
  }
  return Boolean(
    input.faqs?.some((faq) => !faq.question.trim() || !faq.answer.trim()),
  );
}

/**
 * Missing collection copy always fails the build. Production builds also fail
 * on a clearly marked TODO or pending placeholder, matching the legal-page gate.
 * Draft Cups and Plates copy (`pending-owner-review`) may still render.
 */
export function assertCollectionCopy(
  input: CollectionCopyInput,
  options: CollectionCopyAssertOptions,
): void {
  const label = input.slug || 'collection';

  if (collectionCopyIsMissing(input)) {
    throw new Error(`Collection "${label}" is missing intro, buying guide, or FAQ copy.`);
  }

  if (!options.production) {
    return;
  }

  const placeholders = findCollectionTodoPlaceholders(input);
  if (placeholders.length > 0) {
    throw new Error(
      `Collection "${label}" still contains TODO placeholder${placeholders.length === 1 ? '' : 's'}: ${placeholders.join(', ')}.`,
    );
  }
}

export function isCollectionSlug(value: string): value is CollectionSlug {
  return (COLLECTION_SLUGS as readonly string[]).includes(value);
}

export { isKaraftProductionBuild };
