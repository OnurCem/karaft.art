import { canonicalUrl } from './canonical-url';
import {
  overlayBuyUrlError,
  shareSaveUrlFromListingUrl,
  shareSaveUrlMatchesListingId,
} from './etsy/share-save';
import type { PieceAvailability } from './loaders/availability';
import type { MergedPiecePrice } from './loaders/merge-pieces';
import { ETSY_SHOP_URL, SITE_NAME } from './site';

export const SCHEMA_ORG_CONTEXT = 'https://schema.org';

export const SCHEMA_AVAILABILITY = {
  inStock: 'https://schema.org/InStock',
  outOfStock: 'https://schema.org/OutOfStock',
  madeToOrder: 'https://schema.org/MadeToOrder',
} as const;

export interface JsonLdOrganization {
  '@type': 'Organization';
  name: string;
}

export interface JsonLdOffer {
  '@type': 'Offer';
  url: string;
  price: number;
  priceCurrency: string;
  availability: string;
  seller: JsonLdOrganization;
}

export interface JsonLdProduct {
  '@context': typeof SCHEMA_ORG_CONTEXT;
  '@type': 'Product';
  name: string;
  description: string;
  url?: string;
  image?: string[];
  brand: JsonLdOrganization;
  offers?: JsonLdOffer;
}

export interface JsonLdFaqQuestion {
  '@type': 'Question';
  name: string;
  acceptedAnswer: {
    '@type': 'Answer';
    text: string;
  };
}

export interface JsonLdFaqPage {
  '@context': typeof SCHEMA_ORG_CONTEXT;
  '@type': 'FAQPage';
  mainEntity: JsonLdFaqQuestion[];
}

export interface JsonLdOrganizationPage {
  '@context': typeof SCHEMA_ORG_CONTEXT;
  '@type': 'Organization';
  name: string;
  url: string;
  sameAs?: string[];
}

export interface ProductJsonLdInput {
  title: string;
  /** Visible summary already shown on the product page (tagline or fallback). */
  description: string;
  url: string;
  /**
   * Absolute URLs of images the gallery actually renders. Ignored when
   * `mature` is true (MC-07: those pages use the default OG image).
   */
  images: readonly string[];
  mature: boolean;
  availability: PieceAvailability;
  price: MergedPiecePrice | null;
  etsyShareSaveUrl: string;
  etsyShareSaveVerified: boolean;
  listingUrl: string;
  listingId: string;
  production: boolean;
  preview?: boolean;
}

export interface FaqItem {
  question: string;
  answer: string;
}

const KARAFT_ORGANIZATION: JsonLdOrganization = {
  '@type': 'Organization',
  name: SITE_NAME,
};

/**
 * Offer availability matches the label on the product page.
 * Made-to-order uses MadeToOrder so structured data stays accurate (plan D4).
 */
export function productOfferAvailability(
  availability: PieceAvailability,
): string {
  switch (availability) {
    case 'available':
      return SCHEMA_AVAILABILITY.inStock;
    case 'made-to-order':
      return SCHEMA_AVAILABILITY.madeToOrder;
    case 'sold-out':
      return SCHEMA_AVAILABILITY.outOfStock;
    default: {
      const exhaustive: never = availability;
      throw new Error(`Unhandled availability: ${String(exhaustive)}`);
    }
  }
}

/**
 * Offer URL for Product JSON-LD.
 *
 * Production uses only a verified Share & Save link whose listing ID matches
 * the piece. A derived listing URL is allowed outside production. Overlay
 * buy URLs with a query, fragment, or mismatched listing ID are rejected
 * before they can be emitted.
 */
export function productOfferUrl(options: {
  listingId: string;
  listingUrl: string;
  etsyShareSaveUrl: string;
  etsyShareSaveVerified: boolean;
  production: boolean;
}): string | null {
  const verifiedForPiece =
    options.etsyShareSaveVerified &&
    shareSaveUrlMatchesListingId(options.etsyShareSaveUrl, options.listingId);

  if (verifiedForPiece) {
    const buyUrlError = overlayBuyUrlError({
      piece: options.listingId,
      listingId: options.listingId,
      url: options.etsyShareSaveUrl,
    });
    if (buyUrlError) {
      throw new Error(buyUrlError);
    }
    return options.etsyShareSaveUrl;
  }

  if (options.production) {
    return null;
  }

  return shareSaveUrlFromListingUrl(options.listingUrl);
}

/**
 * Product JSON-LD from data the product page already shows.
 * Omits Offer when there is no current public price, or when production
 * has no verified Share & Save link. Never invents ratings, reviews,
 * identifiers, or shipping/return policy.
 */
export function productJsonLd(input: ProductJsonLdInput): JsonLdProduct {
  const product: JsonLdProduct = {
    '@context': SCHEMA_ORG_CONTEXT,
    '@type': 'Product',
    name: input.title,
    description: input.description,
    url: input.url,
    brand: KARAFT_ORGANIZATION,
  };

  // Preview pages keep Product JSON-LD, but drop the page URL and every Offer
  // so no Etsy destination or purchasable offer is published.
  if (input.preview) {
    delete product.url;
  }

  if (!input.mature && input.images.length > 0) {
    product.image = [...input.images];
  }

  const offer = input.preview ? null : productOffer(input);
  if (offer) {
    product.offers = offer;
  }

  return product;
}

function productOffer(input: ProductJsonLdInput): JsonLdOffer | null {
  if (!input.price) {
    return null;
  }

  const url = productOfferUrl({
    listingId: input.listingId,
    listingUrl: input.listingUrl,
    etsyShareSaveUrl: input.etsyShareSaveUrl,
    etsyShareSaveVerified: input.etsyShareSaveVerified,
    production: input.production,
  });

  // Production without a verified Share & Save link emits no Offer at all.
  if (!url) {
    return null;
  }

  return {
    '@type': 'Offer',
    url,
    price: input.price.value,
    priceCurrency: input.price.currency,
    availability: productOfferAvailability(input.availability),
    seller: KARAFT_ORGANIZATION,
  };
}

/**
 * FAQPage JSON-LD from the same FAQ items the collection page renders.
 * Returns null when the collection has no FAQs so the script is omitted.
 */
export function faqPageJsonLd(
  faqs: readonly FaqItem[] | undefined,
): JsonLdFaqPage | null {
  if (!faqs || faqs.length === 0) {
    return null;
  }

  return {
    '@context': SCHEMA_ORG_CONTEXT,
    '@type': 'FAQPage',
    mainEntity: faqs.map((faq) => ({
      '@type': 'Question',
      name: faq.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: faq.answer,
      },
    })),
  };
}

/**
 * Organization JSON-LD for the home page. Logo is omitted until Karaft Art
 * supplies a real logo asset. `sameAs` is the Share & Save shop URL and must
 * satisfy the same Etsy href rule as Offer urls (T-022, T-026).
 */
export function organizationJsonLd(
  site: URL | string | undefined,
  options: { preview?: boolean } = {},
): JsonLdOrganizationPage {
  const organization: JsonLdOrganizationPage = {
    '@context': SCHEMA_ORG_CONTEXT,
    '@type': 'Organization',
    name: SITE_NAME,
    url: canonicalUrl('/', site),
  };

  if (!options.preview) {
    organization.sameAs = [ETSY_SHOP_URL];
  }

  return organization;
}
