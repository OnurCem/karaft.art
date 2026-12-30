# Karaft Art — Task Plan (Phases 2–7)

Source: `plan/implementation-plan-rev3.md` (rev. 3). Architecture: `architecture/adr/0001`–`0005`.
Design sources: `design/source/Karaft Art - Design Handoff.pdf` (PDF p.N below), `design/components.md` and `design/flows.md` (Designer, in progress).

Rules for every task:
- One pull request per task, branch `task/T-xxx-short-name`, CI green (`check`, `test`, `build`, and `test:dist` / Playwright once they exist).
- Everything catalog-related runs on the synthetic fixture snapshot (ADR 0001); no task needs live Etsy credentials. Phase 1 (live API verification, Orchestrator) is out of scope here.
- UI tasks attach screenshots at 1440 px and 390 px to the PR for the Designer's conformance check.
- Design references: "PDF p.N" means the rendered board `design/screenshots/source/pdf-p-NN.png` (e.g. p.2 → `pdf-p-02.png`). Design gap calls are in `design/components.md` section 3.
- Product media frame is 3:2 (Onur, 2026-12-30; replaces the plan's 4:3). Use `--media-aspect: 3 / 2` and the shared `.media-frame`; show non-3:2 photos, videos and posters whole, centered with `object-fit: contain` on `--color-surface` (#F2EDE4). Conformance checks treat the media ratio and the footer changes for C-01 and C-04 as intentional differences from the PDF boards.
- Etsy compliance: every task follows `research/etsy-compliance.md` and ADR 0006; Quality applies its per-PR checklist.
- "Parallel" lists tasks that can run at the same time once dependencies are merged.

Done: T-000 (d8e2bb1), T-001 (63282db), T-003 (ece76b1), T-006 (7f49605). In review: T-004.

---

## Phase 2: Design foundation

### T-001 Design tokens and global styles
- Goal: Add `src/styles/tokens.css` and `global.css` with the exact PDF tokens, reset, `clamp()` type scale, gutters (72/20 px), gaps (24/16 px), focus ring, reduced-motion and 44 px hit areas.
- Depends on: T-000
- Acceptance: A Vitest test parses `tokens.css` and asserts every colour, spacing and type token listed in `design/components.md` exists with the specified value, including `--color-accent-hover: #8E442C`.
- ADRs: 0005. Spec: PDF p.2, `design/components.md` (tokens), plan 4.1, 4.11 (system font stack, D2).
- Size: small. Parallel: T-003, T-006.

### T-002 Primary button, small-accent utility and style-guide page
- Goal: Build the primary button (52–56 px, rust, hover deep rust, focus; no disabled state per `design/components.md` section 3) and the darker-rust small-text utility, shown on a temporary `/_styleguide/` page (excluded from the sitemap, `noindex`).
- Depends on: T-001
- Acceptance: A built-output test confirms `/_styleguide/` renders every button state from PDF p.11 and carries `noindex`; the Designer confirms the page matches PDF p.2 and p.11.
- ADRs: 0005. Spec: PDF p.2, p.11; `design/components.md` (Button).
- Size: small.

### T-001b 3:2 media token, shared frame and docs refresh
- Goal: Set `--media-aspect: 3 / 2` in `src/styles/tokens.css`, add a shared `.media-frame` style in `global.css` (aspect ratio from the token, `--color-surface` background, child `img`/`video` filling the frame with `object-fit: contain`, centered, overriding the reset's `block-size: auto`), and refresh the repo `docs/` copies (design docs, `docs/tasks.md`, ADRs, stale 4:3 text in `docs/implementation-plan.md`) from the project folder.
- Depends on: T-001
- Acceptance: `src/styles/tokens.test.ts` asserts `--media-aspect: 3 / 2` and the `.media-frame` rules, and no file under `docs/` or `src/` mentions a 4:3 media frame.
- ADRs: 0005. Spec: `design/components.md` §1, `design/notes/2026-12-30-media-3x2-task-changes.md`.
- Size: small. Must merge before T-012 and T-014.

## Phase 3: Data pipeline and content model

### T-003 Snapshot and content schemas
- Goal: Define Zod schemas for the Etsy snapshot, piece overlays and collections, and register `pieces` and `collections` in `src/content.config.ts` (loader stub returns overlays only).
- Depends on: T-000
- Acceptance: Vitest tests accept a valid example of each schema and reject an overlay without `etsyListingId`, an unknown `category`, and a snapshot listing with an unrecognized `state`.
- ADRs: 0001, 0002, 0003.
- Size: small. Parallel: T-001, T-006.

### T-004 Fixture snapshot and eight fixture pieces
- Goal: Commit a synthetic snapshot (`data/fixtures/etsy-snapshot.json`), generated 3:2 placeholder images and eight overlays for the PDF pieces, covering available, sold-out, sold-out without price, made-to-order, a retired ID, a non-3:2 photo, a listing without alt text and a listing with no overlay.
- Depends on: T-003
- Acceptance: A Vitest test validates the fixture against the snapshot schema and asserts each listed case is present; no fixture value matches a real Karaft Art listing ID or URL.
- ADRs: 0001, 0003. Spec: PDF p.5–p.8 (piece names, categories, specs).
- Size: medium.

### T-005 Custom content loader merging snapshot and overlay
- Goal: Implement the loader that merges snapshot and overlays into `pieces` (precedence, availability mapping, image roles, `image()` media resized proportionally without cropping or stretching, publication rules) and add a temporary `/_pieces/` page listing every merged piece with its state.
- Depends on: T-004
- Acceptance: Vitest tests show that a listing without an overlay is not published, an overlay with an unverified listing ID is not published, `sold_out` maps to Sold Out, an `active` listing with quantity 0 fails validation, and `/_pieces/` in the build lists exactly the expected fixture pieces.
- ADRs: 0001, 0002, 0003.
- Size: medium.

### T-006 Collection content: mugs, cups, plates
- Goal: Add `src/content/collections/{mugs,cups,plates}.md` with intro, five-section buying guide and 4–5 FAQs each; Mugs copy from the PDF, original drafts for Cups and Plates marked for Onur's review.
- Depends on: T-003 (schema; can start in parallel and rebase)
- Acceptance: `astro check` passes and a Vitest test asserts each collection has an intro, exactly five buying-guide sections and 4–5 FAQs.
- ADRs: 0002. Spec: PDF p.5–p.6.
- Size: small. Parallel: T-001, T-004.

### T-007 Etsy sync script against mocked API
- Goal: Implement `scripts/sync-etsy.mjs` (active discovery, batch lookup with `includes=Images,Videos`, shop ID check, individual lookup for missing IDs, media download keyed by asset ID preserving original dimensions and ratios, snapshot staging, reports, `--dry-run`) tested only against mocked HTTP responses. It handles HTTP 429 by honouring `Retry-After` or exponential backoff with a small retry cap (C-09), and folds in the T-003 QA hardening from `product/backlog.md`: Etsy URLs accepted only as https on etsy.com and its subdomains, price > 0 and valid ISO currency, rejection of contradictory state/quantity, duplicate IDs, retired-and-listed IDs and `is_private` listings, and strict schemas so unknown keys fail.
- Depends on: T-003
- Acceptance: Vitest tests with mocked responses show a complete scan writes a valid snapshot; a failed batch, a timeout and an auth error each exit non-zero without writing; a confirmed 404 marks the ID retired; `--dry-run` writes nothing; the report lists new listings without overlays and listings missing alt text; a 429 with `Retry-After` waits as instructed and a run of 429s stops after the retry cap without writing; and each T-003 hardening case (non-https or look-alike Etsy URL, price 0, bad currency, quantity 0 on active, duplicate ID, private listing, unknown key) fails validation.
- ADRs: 0001, 0003. Spec: plan section 2 "How the sync reads Etsy".
- Size: medium. Parallel: T-004, T-005.

### T-008 `new-piece` scaffold command
- Goal: Add `npm run new-piece <listingId>` that creates `src/content/pieces/<slug>.md` from snapshot data with a category hint and `careVerified: false`.
- Depends on: T-005, T-007
- Acceptance: A Vitest test runs the command against the fixture snapshot and the created overlay validates against the schema with `careVerified: false`; running it for an existing listing ID refuses without overwriting.
- ADRs: 0002.
- Size: small.

## Phase 4: Layout and global components

### T-009 BaseLayout and JsonLd
- Goal: Add `BaseLayout.astro` (unique title and description props, canonical, Open Graph, JSON-LD slot) and a `JsonLd.astro` component that serializes safely.
- Depends on: T-001
- Acceptance: A built-output test confirms the index page has exactly one `<title>`, a meta description, a canonical URL on `https://karaft.art/` with a trailing slash, OG title/description/image, and valid JSON in every `application/ld+json` script.
- ADRs: 0005, 0006. Spec: all page templates, including 404 and the editorial fallback, render the shared footer; favicon and OG metadata follow `design/components.md` (Branding, C-10).
- Size: small. Parallel: T-003–T-007.

### T-010 Header with mobile menu
- Goal: Build `Header.astro` (logo placeholder reading plain text `Karaft Art` until Karaft Art's own `kARafT` mark (as used on the Etsy storefront) is supplied, no Etsy logo (C-10), with `aria-label="Karaft Art home"`, nav, current-page underline, `Visit Etsy Shop ↗` as a plain link to `https://karaftart.etsy.com`) and the mobile menu (Popover API or `<details>`, 56 px rows, focus returns to the toggle), and add Playwright to CI.
- Depends on: T-002, T-009
- Acceptance: A Playwright test at 390 px opens the menu, reaches every link and closes it using only the keyboard, with focus returning to the toggle; the Designer confirms the header matches PDF p.3 and p.4.
- ADRs: 0005. Spec: PDF p.3, p.4; `design/components.md` (Header), `design/flows.md` (navigation).
- Size: medium.

### T-011 Footer and Breadcrumb
- Goal: Build `Footer.astro` (three columns with Karaft Art's own mark, tagline, then a separate Etsy trademark notice, then the bottom line; per `design/components.md` Footer, on every page including 404 and the editorial fallback; notice worded exactly: "The term 'Etsy' is a trademark of Etsy, Inc. This Application uses Etsy's API, but is not endorsed or certified by Etsy.") and `Breadcrumb.astro`.
- Depends on: T-009
- Acceptance: A built-output test finds the exact Etsy trademark sentence in the footer of every built page, including 404, rendered as its own always-visible paragraph before the bottom line, sans 16px / 24px, `--color-text` (#1F1D1A) on `--color-surface` (#F2EDE4), and not lower-contrast or smaller than the other footer text (C-04); the Designer confirms the footer matches the updated Footer spec in `design/components.md`.
- ADRs: 0005, 0006. Spec: PDF p.3–p.6; plan 3a; `design/components.md` (Footer, Branding); `research/etsy-compliance.md` C-01, C-04, C-10.
- Size: small. Parallel: T-010.

## Phase 5: Components

### T-012 ProductCard
- Goal: Build `ProductCard.astro` with price, specLine, sold-out label and View Similar state, and a lazy second-image hover swap only under `(hover: hover) and (pointer: fine)`. Default and hover images use the 3:2 `.media-frame` with the containment rule from `design/components.md` §1.
- Depends on: T-001b, T-002, T-005
- Acceptance: A built-output test on a sandbox page shows the sold-out fixture card has "Sold Out" with the small-accent class and no Buy link, and the available card's second image has `loading="lazy"`; the Designer confirms PDF p.11 card states.
- ADRs: 0003. Spec: PDF p.5, p.11; `design/components.md` (ProductCard).
- Size: small. Parallel: T-013, T-014.

### T-013 FaqAccordion
- Goal: Build `FaqAccordion.astro` on native `<details>`/`<summary>`.
- Depends on: T-001
- Acceptance: A Playwright test with JavaScript disabled opens and closes each FAQ by keyboard.
- ADRs: 0005. Spec: PDF p.5–p.6, p.11.
- Size: small. Parallel: T-012, T-014.

### T-014 MediaGallery without JavaScript
- Goal: Build `MediaGallery.astro` with keyboard-reachable radio controls generated only for available media, 3:2 main frame and thumbnails (`.media-frame`) with contained, centered non-3:2 photos, video and posters on `--color-surface`, mobile thumbnail buttons at least 44 × 44 px, and video with `preload="none"` only when an active video exists.
- Depends on: T-001b, T-005
- Acceptance: A Playwright test with JavaScript disabled switches every frame by keyboard on a fixture piece with video, and a piece without video renders no video control.
- ADRs: 0001, 0005. Spec: PDF p.7–p.8, p.11; plan 4.6.
- Size: medium. Parallel: T-012, T-013.

### T-015 CareStrip and PairsWith
- Goal: Build `CareStrip.astro` (renders only when `careVerified: true`) and `PairsWith.astro` (skips sold-out, tops up from the same category, using the 3:2 ProductCard frame, 3-up desktop, native horizontal scroll at 390 px).
- Depends on: T-012
- Acceptance: Vitest/built-output tests show no care flags render for a `careVerified: false` piece, and PairsWith for a piece whose listed pair is sold out shows three available pieces from the same category.
- ADRs: 0002, 0003. Spec: PDF p.7–p.10.
- Size: small.

### T-016 Component sandbox page
- Goal: Add a `/_sandbox/` page (`noindex`, not in sitemap) showing every component state from PDF p.11, with 3:2 media frames, a contained non-3:2 example, and the footer states of its legal links (default, hover, focus, current page).
- Depends on: T-012, T-013, T-014, T-015
- Acceptance: The Designer confirms `/_sandbox/` shows every state on PDF p.11 at 1440 px and 390 px.
- Spec: PDF p.11.
- Size: small.

## Phase 6: Pages

### T-017 Collection pages
- Goal: Build `CollectionLayout.astro` and `/mugs/`, `/cups/`, `/plates/` (breadcrumb, intro, grid of 3:2 card frames with available first then sold-out, count, buying guide, FAQ).
- Depends on: T-006, T-010, T-011, T-012, T-013
- Acceptance: A built-output test shows each collection page lists its fixture pieces with every available piece before every sold-out piece and a count equal to the total; the Designer confirms `/mugs/` against PDF p.5 and p.6.
- ADRs: 0003. Spec: PDF p.5–p.6; `design/flows.md`.
- Size: medium. Parallel: T-018, T-019.

### T-018 Product detail page
- Goal: Build `/pieces/[slug]/` (3:2 gallery, price, Etsy CTA, story, specs, care strip, pairs-with 3:2 cards), including the sold-out variant with `View Similar →` and subtitle/tagline shown on mobile.
- Depends on: T-010, T-011, T-014, T-015
- Acceptance: A built-output test shows the available fixture piece's CTA is a plain link to its verified Share & Save URL on `https://karaftart.etsy.com` (C-08) with `rel` and `target` per spec, and the sold-out fixture page has `View Similar →` linking to its category and no Buy link; the Designer confirms against PDF p.7 and p.8.
- ADRs: 0001, 0002, 0003, 0006. Spec: PDF p.7–p.8, p.11; plan 4.10.
- Size: medium. Parallel: T-017, T-019.

### T-019 Home page
- Goal: Build `/` (hero with one eager image, shop by collection, "Fresh from the kiln" with six available pieces, studio teaser). Hero, collection cards, product cards and studio teaser use 3:2 frames with the containment rule; images have explicit width and height.
- Depends on: T-010, T-011, T-012
- Acceptance: A built-output test shows exactly one eagerly loaded image on `/` and that "Fresh from the kiln" contains only available pieces (at most six); the Designer confirms against PDF p.3 and p.4.
- ADRs: 0003. Spec: PDF p.3–p.4.
- Size: medium. Parallel: T-017, T-018.

### T-020 Studio & Care page
- Goal: Build `/studio-and-care/` with the narrative and three-column care strip, using placeholder studio photos until Onur supplies them; every studio photo uses a 3:2 frame with the containment rule.
- Depends on: T-010, T-011
- Acceptance: The page builds with one H1 and the Designer confirms it against PDF p.9 and p.10.
- Spec: PDF p.9–p.10.
- Size: small. Parallel: T-017–T-019, T-021.

### T-021 404 page
- Goal: Add a styled `404` page with links to the collections and the Etsy shop.
- Depends on: T-010, T-011
- Acceptance: A built-output test confirms `dist/404.html` exists, has one H1, `noindex`, and links to `/mugs/`, `/cups/`, `/plates/` and `https://karaftart.etsy.com`, and that it uses the shared header and footer with the prominent trademark notice (C-04).
- Spec: none in the PDF (plan 4.8); follow `design/components.md` tokens.
- Size: small.

### T-025 Terms of use and privacy pages
- Goal: Add `/terms/` and `/privacy/` (including the Share & Save terms and a contact address when Onur supplies one, C-05) using the Legal page layout in `design/flows.md` §2.5 (header, breadcrumb, H1, last-updated line, ~68ch prose column with H2 sections, footer), and link both from the footer bottom line on every page as `Terms` and `Privacy`, to the right of `Karaft Art · Izmir, Turkey`, inside `<nav aria-label="Legal">`; copy is drafted for Onur's approval and marked as pending until he approves it.
- Depends on: T-011
- Acceptance: A built-output test confirms `/terms/` and `/privacy/` exist with one H1 each and every built page's footer, including 404, links to both (C-01); the current legal page's link has `aria-current="page"`; production builds fail on empty content, a missing last-updated date or unapproved legal text; the Designer confirms both pages at 1440 px and 390 px.
- ADRs: 0006. Spec: `research/etsy-compliance.md` C-01, C-05; `design/flows.md` §2.5; tokens from `design/components.md`.
- Size: small. Parallel: T-017–T-021.

## Phase 7: SEO and performance

### T-022 Structured data
- Goal: Emit `Product` JSON-LD per piece (with an `Offer` only when a current public price exists; `OutOfStock` for sold-out with price; offer URL from the verified Share & Save link, falling back to the listing URL only outside production), `FAQPage` on collections and `Organization` on home.
- Depends on: T-017, T-018, T-019
- Acceptance: A built-output test shows the available fixture has an `InStock` offer whose price equals the visible price, the sold-out-without-price fixture has no `Offer`, and each collection page has a `FAQPage` matching its visible FAQs.
- ADRs: 0003. Spec: plan section 2, Phase 7.
- Size: medium.

### T-023 Metadata, sitemap, robots and icons
- Goal: Ensure unique titles and descriptions, one H1 per page, sitemap excluding internal pages, `robots.txt` pointing at `/sitemap-index.xml`, favicon set and default OG image, using only Karaft Art's own mark per `design/components.md` (Branding, C-10): no Etsy logo or Etsy-like look in any favicon or OG image.
- Depends on: T-017–T-021, T-025
- Acceptance: A built-output test fails on any page with zero or multiple H1s or a duplicate title or description, and confirms the sitemap includes `/terms/` and `/privacy/` and omits `/_styleguide/`, `/_pieces/`, `/_sandbox/` and `/404`; the Designer confirms that the favicons and default and page-specific OG images use only Karaft Art branding (C-10).
- ADRs: 0005.
- Size: small. Parallel: T-022.

### T-026 Etsy link compliance check
- Goal: Add a built-output test that scans every page for links to Etsy and for redirect mechanisms.
- Depends on: T-017–T-021, T-025
- Acceptance: The test fails if any Etsy link is not a plain `<a href>` on `https://karaftart.etsy.com`, if any page contains a meta refresh, a script that changes `location`, a known link-shortener host or a QR code image linking off-site, or if any page lacks the exact Etsy trademark notice in its own 16px `--color-text` footer paragraph on `--color-surface`, or lacks footer links to `/terms/` and `/privacy/` (C-01, C-04, C-07, C-08).
- ADRs: 0006.
- Size: small. Parallel: T-022, T-023.

### T-024 Performance budget
- Goal: Add Lighthouse CI (mobile preset) for `/`, `/mugs/` and one product page and fix findings until the budget passes.
- Depends on: T-022, T-023, T-026
- Acceptance: Lighthouse CI in the PR workflow reports at least 95 in Performance, Accessibility, Best Practices and SEO and CLS of 0 on all three pages.
- ADRs: 0005.
- Size: medium.

---

## Dependency overview

```mermaid
graph LR
  T000[T-000 done] --> T001 & T003 & T006
  T001 --> T001b
  T001b --> T012 & T014
  T001 --> T002 & T009 & T013
  T003 --> T004 & T007
  T004 --> T005
  T005 --> T008 & T012 & T014
  T007 --> T008
  T002 --> T010 & T012
  T009 --> T010 & T011
  T012 --> T015 & T016 & T017 & T019
  T013 --> T016 & T017
  T014 --> T016 & T018
  T015 --> T016 & T018
  T006 --> T017
  T010 --> T017 & T018 & T019 & T020 & T021
  T011 --> T017 & T018 & T019 & T020 & T021
  T017 --> T022 & T023
  T018 --> T022 & T023
  T019 --> T022 & T023
  T020 --> T023
  T021 --> T023
  T025 --> T023
  T011 --> T025
  T025 --> T026
  T017 --> T026
  T018 --> T026
  T026 --> T024
  T022 --> T024
  T023 --> T024
```

Suggested first wave (parallel): T-001, T-003, T-006. Second wave: T-002, T-004, T-007, T-009.

## Phase 8 launch checks added by Etsy compliance (planned with Phase 8)
- C-01: `/terms/` and `/privacy/` exist, approved by Onur, and are linked from every page including the editorial fallback.
- C-04: the exact trademark notice appears, in its own 16px `--color-text` footer paragraph on `--color-surface`, on every page including the editorial fallback and 404.
- C-07: no redirects, meta refresh, JavaScript redirects, shorteners, click-tracking services or off-Etsy QR codes in front of Etsy links (T-026 runs against the production candidate).
- C-08: every production Etsy link (header, footer, 404, empty-collection line, buy buttons) is a verified `https://karaftart.etsy.com` Share & Save link; the build rejects `www.etsy.com/shop/...` links.
- C-06: Share & Save and destination checks are done by a person in a normal browser or by string comparison, never by automated requests to etsy.com pages.
- C-10: header logo, footer logo, favicons and OG images, including those on the editorial fallback, use only Karaft Art's own mark; no Etsy logo or Etsy-like look.

Open items, not blocking Phases 2–7: Phase 1 live API verification (R1, R4), hosting confirmation (D5, ADR 0004), Phase 8 tasks (planned after Phase 1).
