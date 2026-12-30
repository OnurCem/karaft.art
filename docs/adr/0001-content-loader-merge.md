# ADR 0001: Merge the Etsy snapshot and the editorial overlay in a custom Astro content loader

- Status: Accepted
- Date: 2026-12-30
- Source: plan rev. 3, sections 2 and 4.2–4.4

## Context
Etsy is the source of truth for commerce facts and media (title, price, currency, state, quantity, listing URL, images, video, dimensions, weight). It cannot know a piece's category, story, specifications or which care claims are verified. Pages must never show half-empty or unverified content, and Etsy's API terms require that Etsy-derived content stays fresh (see ADR 0004) and that raw API responses are not committed.

## Decision
- A build-time sync (`scripts/sync-etsy.mjs`) writes a build-local snapshot to `data/etsy/snapshot.json` plus downloaded media under a git-ignored media cache. Raw API responses never enter git, public CI caches or logs.
- A custom loader registered in `src/content.config.ts` (Astro content layer API) reads the snapshot and the overlay files (`src/content/pieces/<slug>.md`, ADR 0002) and emits exactly one `pieces` entry per listing that has both a snapshot record and an overlay. Collection pages, product pages, cards and structured data read only these merged entries.
- Field precedence: commerce facts and media always come from the snapshot. Editorial fields come only from the overlay. Dimensions and weight come from the overlay when set, otherwise from the snapshot.
- Media is exposed through the content-collection `image()` helper on local files so `<Image />` optimises it and emits intrinsic dimensions. No remote `src` strings.
- The snapshot format is defined by a Zod schema shared by the sync, the loader and the fixtures. Development and CI use a committed synthetic fixture snapshot (`data/fixtures/etsy-snapshot.json` with synthetic IDs, prices and URLs, and generated 3:2 placeholder images) selected with `ETSY_SNAPSHOT=fixtures` or by default when no live snapshot exists. Production builds fail if the catalog snapshot is the fixture file or is missing, so fixture-only pieces cannot be published from a launch build.
- Loader validation failures (unknown state, contradictory availability, schema mismatch) fail the build with a message naming the listing ID and field.

## Alternatives considered
- Fetching Etsy at request time (SSR): adds runtime API dependency and rate-limit exposure for a catalog of a few dozen pieces. Rejected.
- Writing everything into markdown by hand: duplicates prices and stock, guaranteed to go stale. Rejected.
- Committing the synced snapshot to git: conflicts with Etsy's storage terms and leaks raw data. Rejected.
- Remote images via `<Image />` with authorized domains: works, but makes media freshness and guarding (ADR 0004) harder. Rejected.

## Consequences
- All catalog work (Phases 3–7) can proceed on fixtures before Phase 1 verifies the live API.
- The snapshot schema is a contract; changing it requires updating the fixture, the sync and the loader in the same PR.
- Every page is static HTML; freshness is enforced at the host, not in the build.
