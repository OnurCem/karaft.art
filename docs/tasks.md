# Karaft Art — Task Plan (Phases 2–7)

Source: `plan/implementation-plan-rev3.md` (rev. 3). Architecture: `architecture/adr/0001`–`0005`.
Design sources: `design/source/Karaft Art - Design Handoff.pdf` (PDF p.N below), `design/components.md` and `design/flows.md` (Designer, in progress).

Rules for every task:
- One pull request per task, branch `task/T-xxx-short-name`, CI green (`check`, `test`, `build`, and `test:dist` / Playwright once they exist).
- Everything catalog-related runs on the synthetic fixture snapshot (ADR 0001); no task needs live Etsy credentials. Phase 1 (live API verification, Orchestrator) is out of scope here.
- UI tasks attach screenshots at 1440 px and 390 px to the PR for the Designer's conformance check.
- Design references: "PDF p.N" means the rendered board `design/screenshots/source/pdf-p-NN.png` (e.g. p.2 → `pdf-p-02.png`). Design gap calls are in `design/components.md` section 3.
- "Parallel" lists tasks that can run at the same time once dependencies are merged.

Done: T-000 Project setup (Phase 0), merged as d8e2bb1.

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

## Phase 3: Data pipeline and content model

### T-003 Snapshot and content schemas
- Goal: Define Zod schemas for the Etsy snapshot, piece overlays and collections, and register `pieces` and `collections` in `src/content.config.ts` (loader stub returns overlays only).
- Depends on: T-000
- Acceptance: Vitest tests accept a valid example of each schema and reject an overlay without `etsyListingId`, an unknown `category`, and a snapshot listing with an unrecognized `state`.
- ADRs: 0001, 0002, 0003.
- Size: small. Parallel: T-001, T-006.

### T-004 Fixture snapshot and eight fixture pieces
- Goal: Commit a synthetic snapshot (`data/fixtures/etsy-snapshot.json`), generated 4:3 placeholder images and eight overlays for the PDF pieces, covering available, sold-out, sold-out without price, made-to-order, a retired ID, a non-4:3 photo, a listing without alt text and a listing with no overlay.
- Depends on: T-003
- Acceptance: A Vitest test validates the fixture against the snapshot schema and asserts each listed case is present; no fixture value matches a real Karaft Art listing ID or URL.
- ADRs: 0001, 0003. Spec: PDF p.5–p.8 (piece names, categories, specs).
- Size: medium.

### T-005 Custom content loader merging snapshot and overlay
- Goal: Implement the loader that merges snapshot and overlays into `pieces` (precedence, availability mapping, image roles, `image()` media, publication rules) and add a temporary `/_pieces/` page listing every merged piece with its state.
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
- Goal: Implement `scripts/sync-etsy.mjs` (active discovery, batch lookup with `includes=Images,Videos`, shop ID check, individual lookup for missing IDs, media download keyed by asset ID, snapshot staging, reports, `--dry-run`) tested only against mocked HTTP responses.
- Depends on: T-003
- Acceptance: Vitest tests with mocked responses show a complete scan writes a valid snapshot; a failed batch, a timeout and an auth error each exit non-zero without writing; a confirmed 404 marks the ID retired; `--dry-run` writes nothing; the report lists new listings without overlays and listings missing alt text.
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
- ADRs: 0005.
- Size: small. Parallel: T-003–T-007.

### T-010 Header with mobile menu
- Goal: Build `Header.astro` (logo placeholder with `aria-label="Karaft Art home"`, nav, current-page underline, `Visit Etsy Shop ↗` to the shop link) and the mobile menu (Popover API or `<details>`, 56 px rows, focus returns to the toggle), and add Playwright to CI.
- Depends on: T-002, T-009
- Acceptance: A Playwright test at 390 px opens the menu, reaches every link and closes it using only the keyboard, with focus returning to the toggle; the Designer confirms the header matches PDF p.3 and p.4.
- ADRs: 0005. Spec: PDF p.3, p.4; `design/components.md` (Header), `design/flows.md` (navigation).
- Size: medium.

### T-011 Footer and Breadcrumb
- Goal: Build `Footer.astro` (three columns, tagline, bottom line, Etsy trademark notice worded exactly as section 1 of the API terms) and `Breadcrumb.astro`.
- Depends on: T-009
- Acceptance: A built-output test finds the exact Etsy trademark sentence in the footer of every built page; the Designer confirms the footer matches PDF p.3 and p.4.
- ADRs: 0005. Spec: PDF p.3–p.6; plan 3a.
- Size: small. Parallel: T-010.

## Phase 5: Components

### T-012 ProductCard
- Goal: Build `ProductCard.astro` with price, specLine, sold-out label and View Similar state, and a lazy second-image hover swap only under `(hover: hover) and (pointer: fine)`.
- Depends on: T-002, T-005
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
- Goal: Build `MediaGallery.astro` with keyboard-reachable radio controls generated only for available media, 4:3 frame with contained non-4:3 media, and video with `preload="none"` only when an active video exists.
- Depends on: T-005
- Acceptance: A Playwright test with JavaScript disabled switches every frame by keyboard on a fixture piece with video, and a piece without video renders no video control.
- ADRs: 0001, 0005. Spec: PDF p.7–p.8, p.11; plan 4.6.
- Size: medium. Parallel: T-012, T-013.

### T-015 CareStrip and PairsWith
- Goal: Build `CareStrip.astro` (renders only when `careVerified: true`) and `PairsWith.astro` (skips sold-out, tops up from the same category, 3-up desktop, native horizontal scroll at 390 px).
- Depends on: T-012
- Acceptance: Vitest/built-output tests show no care flags render for a `careVerified: false` piece, and PairsWith for a piece whose listed pair is sold out shows three available pieces from the same category.
- ADRs: 0002, 0003. Spec: PDF p.7–p.10.
- Size: small.

### T-016 Component sandbox page
- Goal: Add a `/_sandbox/` page (`noindex`, not in sitemap) showing every component state from PDF p.11.
- Depends on: T-012, T-013, T-014, T-015
- Acceptance: The Designer confirms `/_sandbox/` shows every state on PDF p.11 at 1440 px and 390 px.
- Spec: PDF p.11.
- Size: small.

## Phase 6: Pages

### T-017 Collection pages
- Goal: Build `CollectionLayout.astro` and `/mugs/`, `/cups/`, `/plates/` (breadcrumb, intro, grid with available first then sold-out, count, buying guide, FAQ).
- Depends on: T-006, T-010, T-011, T-012, T-013
- Acceptance: A built-output test shows each collection page lists its fixture pieces with every available piece before every sold-out piece and a count equal to the total; the Designer confirms `/mugs/` against PDF p.5 and p.6.
- ADRs: 0003. Spec: PDF p.5–p.6; `design/flows.md`.
- Size: medium. Parallel: T-018, T-019.

### T-018 Product detail page
- Goal: Build `/pieces/[slug]/` (gallery, price, Etsy CTA, story, specs, care strip, pairs-with), including the sold-out variant with `View Similar →` and subtitle/tagline shown on mobile.
- Depends on: T-010, T-011, T-014, T-015
- Acceptance: A built-output test shows the available fixture piece's CTA links to its Etsy URL with `rel` and `target` per spec, and the sold-out fixture page has `View Similar →` linking to its category and no Buy link; the Designer confirms against PDF p.7 and p.8.
- ADRs: 0001, 0002, 0003. Spec: PDF p.7–p.8, p.11; plan 4.10.
- Size: medium. Parallel: T-017, T-019.

### T-019 Home page
- Goal: Build `/` (hero with one eager image, shop by collection, "Fresh from the kiln" with six available pieces, studio teaser).
- Depends on: T-010, T-011, T-012
- Acceptance: A built-output test shows exactly one eagerly loaded image on `/` and that "Fresh from the kiln" contains only available pieces (at most six); the Designer confirms against PDF p.3 and p.4.
- ADRs: 0003. Spec: PDF p.3–p.4.
- Size: medium. Parallel: T-017, T-018.

### T-020 Studio & Care page
- Goal: Build `/studio-and-care/` with the narrative and three-column care strip, using placeholder studio photos until Onur supplies them.
- Depends on: T-010, T-011
- Acceptance: The page builds with one H1 and the Designer confirms it against PDF p.9 and p.10.
- Spec: PDF p.9–p.10.
- Size: small. Parallel: T-017–T-019, T-021.

### T-021 404 page
- Goal: Add a styled `404` page with links to the collections and the Etsy shop.
- Depends on: T-010, T-011
- Acceptance: A built-output test confirms `dist/404.html` exists, has one H1, `noindex`, and links to `/mugs/`, `/cups/`, `/plates/` and the shop link.
- Spec: none in the PDF (plan 4.8); follow `design/components.md` tokens.
- Size: small.

## Phase 7: SEO and performance

### T-022 Structured data
- Goal: Emit `Product` JSON-LD per piece (with an `Offer` only when a current public price exists; `OutOfStock` for sold-out with price; offer URL from the verified Share & Save link, falling back to the listing URL only outside production), `FAQPage` on collections and `Organization` on home.
- Depends on: T-017, T-018, T-019
- Acceptance: A built-output test shows the available fixture has an `InStock` offer whose price equals the visible price, the sold-out-without-price fixture has no `Offer`, and each collection page has a `FAQPage` matching its visible FAQs.
- ADRs: 0003. Spec: plan section 2, Phase 7.
- Size: medium.

### T-023 Metadata, sitemap, robots and icons
- Goal: Ensure unique titles and descriptions, one H1 per page, sitemap excluding internal pages, `robots.txt` pointing at `/sitemap-index.xml`, favicon set and default OG image.
- Depends on: T-017–T-021
- Acceptance: A built-output test fails on any page with zero or multiple H1s or a duplicate title or description, and confirms the sitemap omits `/_styleguide/`, `/_pieces/`, `/_sandbox/` and `/404`.
- ADRs: 0005.
- Size: small. Parallel: T-022.

### T-024 Performance budget
- Goal: Add Lighthouse CI (mobile preset) for `/`, `/mugs/` and one product page and fix findings until the budget passes.
- Depends on: T-022, T-023
- Acceptance: Lighthouse CI in the PR workflow reports at least 95 in Performance, Accessibility, Best Practices and SEO and CLS of 0 on all three pages.
- ADRs: 0005.
- Size: medium.

---

## Dependency overview

```mermaid
graph LR
  T000[T-000 done] --> T001 & T003 & T006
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
  T022 --> T024
  T023 --> T024
```

Suggested first wave (parallel): T-001, T-003, T-006. Second wave: T-002, T-004, T-007, T-009.

Open items, not blocking Phases 2–7: Phase 1 live API verification (R1, R4), hosting confirmation (D5, ADR 0004), Phase 8 tasks (planned after Phase 1).
