# ADR 0004: Hosting and freshness enforcement on Cloudflare Workers with a private R2 bucket

- Status: Proposed (decision D5; must be confirmed by Onur before Phase 8 provisioning)
- Date: 2026-12-30
- Source: plan rev. 3, section 2 "Production refresh and release", section 3a and decision D5

## Context
Etsy's API terms require listing content to be refreshed at least every six hours and to stop being shown when its status is unknown beyond that. A purely static host keeps serving the last build forever if CI stops. The site must expire Etsy-derived content on its own, without depending on CI or alerting.

## Decision
- Host the site on a Cloudflare Worker. Astro release bundles and a single production record (`releaseId`, input digest, `verifiedAt`, minimal route and redirect history) live in a private R2 bucket. Release objects are never publicly addressable; alternate public production/preview URLs are disabled.
- On every request to Etsy-derived output (catalog HTML, product JSON-LD, listing media and all generated variants, posters, social images) the Worker reads the record. If it is present and `verifiedAt` is less than six hours old, it serves the referenced release with `Cache-Control: no-store`. Otherwise catalog HTML returns a separately bundled editorial fallback (own copy, own imagery, verified shop link, no API content, no Product offers) with `503` and `Retry-After`, and guarded media is unavailable. Studio pages and site-owned fingerprinted assets stay available with long cache lifetimes.
- A single serialized production GitHub Actions workflow runs hourly (dispatched by an external scheduler with a repo-scoped credential), on default-branch pushes and on manual dispatch. It computes an input digest (normalized catalog fields, media bytes, routes/redirects, overlays, sources, lockfile; no volatile timestamps). Equal digest and release present: renew `verifiedAt` only. Changed digest or missing release: build, upload an immutable candidate, verify its manifest, then atomically replace the record. Failures before the record write leave the old release live.
- An independent monitor outside GitHub Actions alerts at five hours or on a missing record. A daily cleanup removes failed candidates, superseded releases and expired snapshots.

## Alternatives considered
- Static hosting (GitHub Pages, Netlify/Vercel static) with hourly rebuilds: no request-time expiry if CI stops. Rejected.
- SSR with live API calls: runtime dependency on Etsy and rate limits. Rejected.
- Equivalent hosts (e.g. Vercel or Netlify edge functions with private blob storage) are acceptable if they provide request-time expiry and private release storage; the choice is Onur's (D5).

## Consequences
- Phases 2–7 build a plain static Astro site and do not depend on this ADR; all of this is Phase 8 work.
- The Worker, workflow and storage need Cloudflare credentials stored only in CI secrets.
