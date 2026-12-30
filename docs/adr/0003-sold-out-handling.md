# ADR 0003: Publication states, sold-out pages and retirement

- Status: Accepted. Update 2026-12-30: the sold-out archive uses the public API-key batch endpoint; no OAuth (R1, R2 closed).
- Date: 2026-12-30
- Source: plan rev. 3, section 2 "Sold-out behaviour" and "Field mapping"

## Context
Sold pieces still bring visitors from Instagram and search, so their pages should stay useful. The public active-listings endpoint cannot discover listings that were already sold out, and a missing listing in one API response must not delete a page by accident.

## Decision
- Published states are `active` and `sold_out`. Draft, inactive, expired and private listings are never published.
- Availability mapping: `sold_out` → Sold Out; `active` with quantity > 0 → Available; Made to Order only from a verified overlay `fulfillment` label or a confirmed processing profile. Any unrecognized or contradictory state is a validation failure.
- Sold-out pieces keep their page. Cards and pages show "Sold Out" in the darker rust small-text colour (`--color-accent-hover`), and `Buy on Etsy ↗` becomes `View Similar →` linking to the piece's category page. A fresh, publicly displayable price is shown with an `OutOfStock` offer; otherwise the price and the `Offer` are omitted.
- Ordering: collection grids show available pieces first, then sold-out, each group by `sortOrder`; the count includes both. Home "Fresh from the kiln" shows only available pieces. "Pairs well with" skips sold-out pieces and tops up from the same category.
- Discovery: the sync queries the union of active IDs, overlay IDs and previously published IDs (recorded in production, ADR 0004), so an empty CI cache cannot erase the archive. The first release is seeded from sold-out IDs collected in Shop Manager.
- Retirement: a previously published ID is retired only after a definitive nonpublic state or a confirmed 404 from an individual lookup during a complete, successful scan. A retired piece loses its page, media and sitemap entry on the next successful release; its slug permanently redirects (301) to its category page via the route history. A restored listing reclaims its original slug. Ambiguous disappearance, failed batches, auth errors, rate limits and timeouts make the sync incomplete; nothing is retired and freshness is not renewed.

## Alternatives considered
- Removing sold-out pages: loses inbound links and search equity. Rejected.
- 404 for retired pieces: breaks shared links. Rejected in favour of category redirects.

## Consequences
- Fixtures must include an available, a sold-out, a sold-out-without-price, a retired and a made-to-order piece.
- If Phase 1 shows neither the public nor the owner-authorized path supports the archive, this ADR is revisited and the sold-out launch check goes back to the user for a scope decision.
