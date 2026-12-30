# ADR 0002: Editorial overlay model for pieces and collections

- Status: Accepted
- Date: 2026-12-30
- Source: plan rev. 3, sections 2, 4.4, 4.9 and 7

## Context
Each published piece needs hand-written editorial data that Etsy does not provide, and claims about safety and care must never be inferred from Etsy text.

## Decision
- One overlay per piece at `src/content/pieces/<slug>.md`. The **filename is the slug** and therefore the route `/pieces/<slug>/`. An Etsy title change never changes a route.
- Frontmatter (validated with Zod):
  - `etsyListingId` (required, string of digits)
  - `category`: `mugs | cups | plates` (saucers go under `plates`, decision D1)
  - `glaze`, `specLine` (short spec line for cards)
  - `specifications`: capacity, clay and firing, and optional dimensions/weight overrides
  - `care`: `{ foodSafe, leadFree, microwaveSafe, dishwasherSafe }` booleans plus `careVerified: boolean` (default `false`). Care flags and any care wording render only when `careVerified: true`.
  - `careConfirmedBy` and `careConfirmedAt`: optional owner confirmation. `careConfirmedBy` must be `owner` and `careConfirmedAt` must be a real ISO date (`YYYY-MM-DD`) or ISO-8601 timestamp; impossible dates such as `2026-02-31` are rejected. Production builds fail, naming the piece, if `careVerified` is true or any food-safe, lead-free, microwave-safe or dishwasher-safe flag is true without both confirmation fields. Fixture overlays and non-production builds may omit them.
  - `pairsWith`: list of slugs; `featured: boolean`; `sortOrder: number`
  - `imageRoles`: optional map of Etsy image ID to `front | rim | base | lifestyle`; without it roles follow photo rank in that order
  - `fulfillment`: optional verified label (`made-to-order`), only when verified
  - `etsyShareSaveUrl`: optional seller-supplied Share & Save URL override; must be an https URL on `karaftart.etsy.com` (ADR 0006)
- The markdown body is the piece's original story.
- A listing with no overlay is not published; the sync lists it under "new listings without an overlay". `npm run new-piece <listingId>` scaffolds an overlay from snapshot data (title-based slug, category hint from `taxonomy_id`, `shop_section_id`, `tags`) with `careVerified: false`.
- An overlay whose listing ID has never been verified in a successful sync blocks publication of that piece and creates no redirect.
- Collections (`mugs`, `cups`, `plates`) are a second content collection at `src/content/collections/<slug>.md` with title, intro, a five-section buying guide and 4–5 FAQs.

## Alternatives considered
- Etsy tags or sections as the category source: inconsistent and seller-editable without review. Used only as a hint for `new-piece`.
- A single JSON/YAML file for all overlays: harder to review per piece and to write long story copy. Rejected.

## Consequences
- Adding a piece to the site is a deliberate, reviewable git change.
- The launch checklist can list every piece with `careVerified: false` mechanically.
