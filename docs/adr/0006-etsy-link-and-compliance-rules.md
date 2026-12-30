# ADR 0006: Etsy links and compliance rules in the codebase

- Status: Accepted
- Date: 2026-12-30
- Source: `research/etsy-compliance.md` section 4 (C-01, C-02, C-04, C-06, C-07, C-08, C-09, C-10); Onur's rule that nothing may violate Etsy policy or risk the shop

## Context
Etsy's API terms and Share & Save program set rules on how the site links to Etsy, shows Etsy's marks, and calls the API. Breaking them risks the shop, so they must be enforced by code and tests, not by memory.

## Decision
- **Links:** every Etsy link on the site is a plain `<a href>` to an https URL on `karaftart.etsy.com` (shop link or verified Share & Save listing link). No redirects, meta refresh, JavaScript navigation, shorteners, click-tracking services or QR codes in front of Etsy links. `www.etsy.com/shop/...` is not used in production. A built-output test (T-026) enforces this.
- **Purchase links:** production buy buttons use only a verified Share & Save URL (overlay override or a confirmed automatic source). A plain API `url` is a development fallback; production validation rejects a purchasable piece without a verified link.
- **Trademark notice:** the exact API-terms sentence appears on every page, including 404 and the editorial fallback, at least as legible as the other footer text. No Etsy logo, orange or Etsy-styled mark anywhere, including favicons and OG images.
- **Legal pages:** `/terms/` and `/privacy/` exist and are linked from every page's footer; their copy needs Onur's approval.
- **API use:** the sync handles 429 with `Retry-After` or capped exponential backoff and never retries in a tight loop. No automated requests to etsy.com web pages; link checks are done by a person or by string comparison.
- **No tracking:** no analytics, pixels or marketing tags (D6). Any future Instagram/Meta feed, pixel or marketing integration needs a compliance check first.

## Consequences
- New tasks T-025 (legal pages) and T-026 (link compliance test); acceptance updates in T-007, T-010, T-011, T-018, T-021.
- Phase 8 launch checks include C-01, C-04, C-06, C-07 and C-08.
