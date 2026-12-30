# Karaft Art Implementation Plan (rev. 3)

Static Astro site for `https://karaft.art`. Every buy action goes to Etsy. No cart, checkout, blog, newsletter, accounts or search.

Sources: `Karaft Art - Design Handoff.pdf` (12 pages) and `karaft_art_claude_code_handoff.md`.

**Status** — Ready for fixture-based development. Production launch depends on the four acceptance checks in Phase 8.

This revision defines how production stops serving stale Etsy content, retries failed releases, preserves sold-out product pages, and verifies Share & Save purchase links.

---

## 1. Routes

| Route | Page | Design source |
| :--- | :--- | :--- |
| `/` | Home: hero, shop by collection, "Fresh from the kiln" (6), studio teaser | PDF p.3 / p.4 |
| `/mugs/`, `/cups/`, `/plates/` | Collection: breadcrumb, intro, grid, buying guide, FAQ | PDF p.5 / p.6 (Mugs = template) |
| `/pieces/[slug]/` | Product detail: gallery, Etsy CTA, story, specs, care strip, pairs-with | PDF p.7 / p.8 |
| `/studio-and-care/` | Narrative and 3-column care strip | PDF p.9 / p.10 |
| `/404` | Not in the handoff, but needed | n/a |

---

## 2. Data architecture: Etsy as source of truth, local file for editorial

Etsy has the commerce facts and the media. It cannot know which category a piece belongs to, how to write the story, or which care claims are verified. So each piece is the **merge of two sources**.

| Source | Provides | Lives in |
| :--- | :--- | :--- |
| **Etsy API** (synced) | title, price, currency, stock, state, listing URL, images (+ alt text, dimensions), video (+ poster), and available dimensions and weight | Build-local `data/etsy/snapshot.json` and media. Use short-lived private storage for reusable data and the released site bundle. |
| **Overlay** (hand-written, in git) | Etsy listing ID, category, glaze, short spec line, original story, specifications, care flags + `careVerified`, `pairsWith`, `featured`, `sortOrder`, optional photo roles keyed by image ID, optional verified fulfillment label, and a seller-supplied Share & Save URL when needed | `src/content/pieces/<slug>.md` |

How it works:
- A **custom Astro content loader** reads the snapshot and the overlay and builds one `pieces` entry per listing that has an overlay. Collection pages, product pages and structured data read only that merged entry.
- The **slug is the overlay filename**. The Etsy listing ID is a separate frontmatter field. An Etsy title change leaves the route intact.
- A listing **with no overlay is not published.** The sync prints "new listings without an overlay". `npm run new-piece <listingId>` scaffolds one from API data. This stops half-empty pages and unverified claims going live by accident.
- Care claims (food safe, lead-free, microwave, dishwasher) are **never inferred from Etsy text.** They come from the overlay and only render when `careVerified: true`. Production builds also require `careConfirmedBy: owner` and `careConfirmedAt` as an ISO date before those flags or `careVerified: true` may ship.
- Commit synthetic test data only. Keep raw responses out of repository files, public CI caches and logs. Use a private, replaceable snapshot for operational reuse and report counts and validation failures in CI.

### How the sync reads Etsy (checked against Etsy's API spec via the Etsy MCP server)

Start with the public listing endpoints. The app sends its secret credentials as `x-api-key: <keystring>:<shared_secret>`. Phase 1 determines whether owner OAuth is needed for the sold-out archive.

1. **Discover active listings:** `findAllActiveListingsByShop` (`GET /v3/application/shops/{shop_id}/listings/active`). Needs the API key only. Paginated.
2. **Fetch known listings:** `getListingsByListingIds` (`GET /v3/application/listings/batch`, up to 100 IDs per request) with `includes=Images,Videos`. Query the union of active IDs, overlay IDs, and previously published IDs. Check every response against the configured shop ID. Accept only publishable listings and exclude private listings.
3. **Seed the first release:** collect the existing sold-out IDs in Shop Manager and add overlays for the pieces in the archive. The public active endpoint cannot discover listings that were already sold out. Previously published IDs and their routes are recorded in production so an empty CI cache cannot erase the archive.
4. **Verify sold-out behavior before committing to the public path.** Test a known active ID and a known sold-out ID for state, media and price. Etsy documents the batch endpoint's owner-only states, while the actual sold-out fields for Karaft Art still need verification. If the public response is insufficient, test owner-authorized `getListingsByShop?state=sold_out` with `listings_r`. Confirm what may be displayed publicly before using owner-only fields. If neither path supports the archive, the sold-out launch check remains open for a scope decision. [Etsy API reference](https://developers.etsy.com/documentation/reference/#operation/getListingsByListingIds)

An incomplete page, failed batch, or ambiguous disappearance makes the sync incomplete and prevents freshness renewal. For a previously published missing ID, use an individual lookup to distinguish an omitted batch result from a confirmed withdrawal. A definitive nonpublic state or a confirmed 404 on a successful complete scan can retire an existing route. Auth failures, rate limits, timeouts and unverified new overlay IDs follow the failure path.

### Field mapping

| Site field | Etsy source (field names from the API spec) |
| :--- | :--- |
| `title`, `description` | `title`, `description` |
| `price`, `currency` | `price` (`amount` / `divisor`, `currency_code`) is the listing's minimum price. Use “From” if verified variants have different prices. Use the verified listing currency and let Etsy show the final buyer price. |
| `availability` | Map `state: sold_out` to Sold Out. Publish an active piece as available only with positive quantity. Show Made to Order from a verified fulfillment overlay or a confirmed processing profile. Treat an unrecognized or contradictory state as a validation failure. |
| `images[]` | `images[]` sorted by `rank`: `url_fullxfull` (up to 3000 px), `full_width`, `full_height`, `alt_text`, `listing_image_id`, `hex_code` (usable as a placeholder colour while loading) |
| `video` | `videos[0]` when `video_state: active`: `video_url`, `thumbnail_url`, `width`, `height`, `video_id` |
| `etsyUrl` | `url` |
| `etsyShareSaveUrl` | Use a seller-supplied listing link or an automatic source whose Share & Save attribution has been confirmed for Karaft Art. Production requires a verified link for each Buy on Etsy CTA. A plain API listing URL is a development fallback unless confirmed for attribution. [Etsy Share & Save](https://help.etsy.com/hc/en-us/articles/16981332744087-How-to-Save-on-Etsy-Fees-with-the-Share-Save-Program) |
| Weight, dimensions | `item_weight` + `item_weight_unit`, `item_length` / `item_width` / `item_height` + `item_dimensions_unit`, used when the overlay leaves them empty |
| Capacity, clay and firing, glaze, care claims | overlay only (not in the API) |
| Category hint for `new-piece` | `taxonomy_id`, `shop_section_id`, `tags` |

### Share & Save links supplied by Karaft Art

- Use the [Karaft Art shop link](https://karaftart.etsy.com) for the header and footer shop links and the editorial fallback.
- Use the [Share & Save link for listing 4480301420](https://karaftart.etsy.com/listing/4480301420/handmade-stoneware-mug-natural-drip) for that listing's purchase button and as the Phase 1 validation example. Record the link alongside its Etsy listing ID in the overlay.
- Etsy's API spec defines `url` as the regular listing-page URL and exposes no dedicated Share & Save field or endpoint. Before collecting links in bulk, compare the live API's `url` and `listing_id` with the supplied example. Check whether using the API URL as-is, or using its listing path on `karaftart.etsy.com`, matches links copied from **Share listing** across a small sample. Ask Etsy to confirm attribution for any derived URL format before relying on it across the catalog. Opening the correct listing verifies the destination only. [Etsy listing API](https://developers.etsy.com/documentation/reference/#operation/getListingsByListingIds)
- If the check confirms a reliable automatic source, resolve links by listing ID during sync. Use **Share listing** in Shop Manager or the Etsy Seller app for items that still need a link, and keep those URLs as overrides. The sync should report missing links by listing ID so the seller only sees items that need attention. [Etsy Share & Save](https://help.etsy.com/hc/en-us/articles/16981332744087-How-to-Save-on-Etsy-Fees-with-the-Share-Save-Program)

### Sold-out behaviour

- **Published states:** `active` and `sold_out`. Draft, inactive and expired listings are hidden.
- **Cards and pages:** show `Sold Out` in dark rust. Keep the page live and replace `Buy on Etsy ↗` with `View Similar →` linking to its category (PDF p.11). With a fresh, publicly displayable price, show that price and emit an `OutOfStock` offer. Otherwise omit the price and the `Offer`. [Google Product snippet requirements](https://developers.google.com/search/docs/appearance/structured-data/product-snippet)
- **Ordering:** in each collection grid, available pieces first, then sold-out. The "3 pieces" count includes both.
- **Home "Fresh from the kiln":** only available pieces.
- **Pairs well with:** sold-out pieces are skipped and the row is topped up from the same category.
- **Confirmed retirement:** for a previously published listing that is withdrawn, remove its page, media references and sitemap entry on the next successful release. Keep its slug and category redirect in the production route record across future releases. Allow a restored listing to reclaim its original route. An overlay ID that has never been verified blocks publication and creates no redirect.

### Media

- The sync keys media by Etsy asset ID and revalidates the source when it changes. Include media content hashes in release change detection. Astro's `<Image />` optimises local images and emits intrinsic dimensions.
- **Roles** (`front`, `rim`, `base`, `lifestyle`) default to photo rank. Use Etsy image IDs in overlays to pin roles across reordering.
- Keep the 3:2 frame and contain non-3:2 photos and video at their natural aspect ratios. Report ratio mismatches for editorial review. Render gallery controls only for available media, including the video control only when an active video is present.
- **Alt text:** Etsy's `alt_text` if set, otherwise generated from title + role. The sync reports listings missing alt text.
- The hero can reuse an available featured piece's lifestyle image. Use Karaft Art's own studio photography for the studio pages and the editorial fallback (see section 8).

### Production refresh and release

1. **Trigger the workflow.** Run a single production GitHub Actions workflow hourly, on default-branch pushes, and on manual dispatch. For production, use an external hourly scheduler to dispatch the workflow with a credential scoped to that repository and workflow permission. This avoids relying on GitHub's public-repository schedule after 60 days of inactivity. Serialize production runs and resolve the current default-branch commit when each run starts. [GitHub workflow triggers](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows)
2. **Check the whole catalog.** Validate all pages, batch results, required media, publication states and production links. Use the start of a fully successful sync as `verifiedAt` so the oldest check in the batch sets the deadline. Keep the API credentials and hosting credentials in CI secrets.
3. **Compare with the live release.** Calculate a digest from normalized catalog fields, media bytes, route and redirect data, overlays, site and build sources, and the lockfile. Exclude volatile sync timestamps. Read the production release record from private durable storage. For an equal digest, check that its release is still present, then renew `verifiedAt` without rebuilding. For a changed digest or missing build, build, upload an immutable candidate and check its route/media manifest before atomically replacing the production record. Store the release ID, input digest, `verifiedAt` and the minimal route history there. If publication fails before the record is written, the old release stays live and the next run retries. If a write times out, reread the record to verify which release is live. [Cloudflare R2 consistency](https://developers.cloudflare.com/r2/reference/consistency/)
4. **Check freshness on each catalog request.** The reference host is a Cloudflare Worker that reads the production record directly from a private R2 bucket. When the record is present and less than six hours old, serve the referenced Astro release. At six hours, or when the record or release is unavailable, serve a separately bundled editorial fallback with Karaft Art's own copy, imagery and verified shop link. Catalog HTML returns the fallback with a temporary `503` and `Retry-After`. Studio content remains available. [Etsy API terms](https://www.etsy.com/legal/api)
5. **Protect every route to Etsy content.** Apply the freshness check to catalog HTML, product JSON-LD, listing media and their generated variants, including posters and social images. Return `Cache-Control: no-store` for guarded responses so browsers and shared caches use the gate on each request. Keep release objects private, disable alternate public production/preview URLs, and give long cache lifetimes only to independently published site assets. The fallback has no API-sourced content or Product offers.
6. **Monitor and clean up.** Have a monitor outside GitHub Actions check the public freshness status and alert at five hours or on a missing record. The site expires automatically even if neither CI nor alerting runs. Keep one reusable private snapshot and the live release. Delete failed candidates when possible and remove superseded artifacts and snapshots once no release needs them. A daily cleanup removes abandoned uploads and expired catalog data, retaining the minimal route history for recovery. Future webhooks can trigger the same workflow once Etsy confirms seller-app eligibility.

---

## 3. Etsy API risks

Checked against Etsy's API spec and guides through the Etsy MCP server.

| # | Question | Answer | Status |
| :-- | :--- | :--- | :--- |
| R1 | Do sold-out listings need OAuth? | Start with an API-key batch request for a known sold-out ID. Test an owner-authorized lookup if the public response is insufficient. | **Open until Phase 1 verifies the shop.** |
| R2 | OAuth tokens in CI | If Phase 1 needs OAuth, use a seller-authorized `listings_r` token. Store refresh credentials privately and persist refreshed tokens securely. Test unattended refresh before launch. | **Conditional on R1.** |
| R3 | Etsy API terms for retention, freshness and attribution | Section 3a maps the terms to the launch checks and production design. | **Verify in Phase 8.** |
| R4 | Share & Save links through the API | The API lists a generic `url`. Compare live data with Shop Manager before deciding whether to automate link resolution or use seller-supplied links. | **Verification required for production CTAs.** |
| R5 | App approval and rate limits | Seller apps have a light approval. ~3 requests per sync is negligible. | **Low.** Register the seller app now. Development continues on fixtures meanwhile. |
| R6 | OAuth callback URL (only if OAuth is ever used) | Etsy requires an exact, pre-registered **`https://`** URL. `http://localhost` is rejected. | Register `https://karaft.art/oauth/callback` if the form asks for one. The authorisation code is readable from the browser address bar even before the site exists. |

---

### 3a. What Etsy's API Terms of Use require

Read in the built-in browser on 3 Dec 2026 (https://www.etsy.com/legal/api, last updated 5 Nov 2026). Paraphrased; section numbers refer to the terms.

| Term | What it means for this site | Where it lands in the plan |
| :--- | :--- | :--- |
| **Freshness (s.5, Display of Data)** | Check listing content at least every six hours during normal operation. When its status is unknown beyond the deadline, show the editorial fallback. | Hourly sync, host-level expiry, independent failure alerts |
| **Storage (s.5)** | Limit storage to the snapshots, media and builds needed to operate the catalog. Commit synthetic fixtures and schema notes. | Private storage, bounded cleanup, minimal route history |
| **Trademark notice (s.1):** a fixed sentence saying "Etsy" is Etsy's trademark and that the app uses Etsy's API without Etsy's endorsement must be shown prominently. | Add it to the footer on every page. | Phase 4, `Footer.astro` |
| **Branding (s.1, s.5):** Etsy's marks must be less prominent than your own; no implied endorsement; don't copy Etsy's look and feel. | "Buy on Etsy ↗" as plain text is fine. No Etsy logo, no Etsy orange, no Etsy-like layout. The design already uses its own palette. | Design check in Phase 7 |
| **No circumventing checkout / diverting sales (s.5):** | The site never sells; every purchase goes to the Etsy listing. This matches the design. | Already the core of the design |
| **Minimum data (s.5)** | Request listing fields and `includes=Images,Videos` for the catalog. Use owner access only if the public lookup cannot validate the archive. | Section 2 |
| **App purpose approval (s.3):** Etsy approves the stated purpose and later changes. | Describe the site accurately when registering, and tell Etsy before adding webhooks or other new uses. | Section 8 |
| **Dormant apps (s.3):** no successful call for 6 months may lead to suspension. | Hourly sync avoids this. | Periodic refresh |
| **Credentials (s.2):** you are responsible for keeping the key secret; one key per app. | Secrets only in `.env` (local) and GitHub secrets. | Phase 1, Phase 8 |

Clauses written for apps other sellers use (support email, user terms and privacy policy, 30-day withdrawal notice) don't fit a site whose only API user is your own shop. Site visitors never touch the API. Worth confirming with Etsy in the app description if in doubt.

## 4. Design and implementation decisions

1. **Accent contrast.** `#A8553A` on Soft Clay `#F2EDE4` is 4.47:1, just below AA for small text (on Alabaster it is 4.92:1, fine). **Fix:** small accent text (the "Sold Out" label, eyebrows on clay bands) uses `--color-accent-hover` `#8E442C` (6.57:1 on Alabaster). Buttons and large text keep `#A8553A`. All other token pairs match the PDF.
2. **Astro content layer.** Use `src/content.config.ts` and the custom loader API. Confirm the supported Node version when pinning Astro in Phase 0.
3. **Image schema.** Plain `src` strings would skip optimisation. **Fix:** media is downloaded locally and exposed through the content-collection `image()` helper.
4. **Unverified claims.** **Fix:** care claims render only when `careVerified: true` in the overlay. The launch checklist lists every piece where it is still false.
5. **Sold-out sync.** Seed and verify the archive in Phase 1. Use explicit listing state to distinguish sale, retirement and failed lookup.
6. **Gallery without JavaScript.** Use keyboard-reachable radio inputs and labels to show the selected frame with `:has(:checked)`. Generate controls from available media and use `preload="none"` for video.
7. **Card hover swap.** Uses the second image, lazy-loaded, only inside `@media (hover: hover) and (pointer: fine)`.
8. **Missing from the handoff.** Added: 404 page, favicon set, default Open Graph image, `robots.txt`, and `sortOrder`.
9. **Saucer category.** The PDF's Oat Stoneware Saucer has no category. **Fix:** saucers go under Plates.
10. **390 px product page** drops the subtitle and tagline that desktop shows. **Fix:** show both on mobile.
11. **Fonts.** Baskerville and Avenir Next exist only on Apple devices. Default stays the handoff's system stack. Self-hosting a close match later is optional.

---

## 5. Phases

Each phase ends with something I can check in the browser at 1440 px and 390 px.

### Phase 0: Project setup
- Scaffold Astro (minimal template, TypeScript strict) in this repo.
- `@astrojs/sitemap`, `site: 'https://karaft.art'`, `trailingSlash: 'always'`, directory build format.
- `.nvmrc`, `.gitignore` (including media cache and secrets), README with run commands.
- **Done when:** `npm run dev` and `npm run build` pass.

### Phase 1: Etsy catalog and Share & Save verification
- You register an Etsy **seller app** and put the keystring, shared secret and shop ID in a local `.env` file that stays out of git.
- Get one active and one known sold-out listing ID from Shop Manager. Call `findAllActiveListingsByShop`, then `getListingsByListingIds` with `includes=Images,Videos` for both IDs. Follow the OAuth branch in section 2 if the public response is insufficient.
- Record field presence, state, photo ratios and alt-text coverage in `docs/etsy-api-notes.md`. Use synthetic IDs, prices and URLs in committed fixtures. Include cases for missing price and media, a retired listing, and an incomplete response.
- Start the Share & Save comparison with listing `4480301420`. Confirm enrollment and decide which links the sync can resolve automatically. Collect seller-supplied links for the remaining items before launch.
- **Done when** the signed-off API path handles a known sold-out listing, the archive seed is available, and the Share & Save source for production is decided.

### Phase 2: Design foundation
- `tokens.css` with the exact tokens, `global.css` with reset, type scale as `clamp()`, 72 px / 20 px gutters, 24 px / 16 px gaps, focus ring, reduced-motion, 44 px hit areas.
- Primary button (52-56 px, rust, hover deep rust) and the darker-rust small-text utility.
- **Done when:** a temporary style-guide page matches PDF p.2 and the p.11 button states.

### Phase 3: Data pipeline and content model
- `scripts/sync-etsy.mjs` fetches listings and media, validates the complete catalog, and stages the snapshot and media locally. It reports new listings, missing alt text, unexpected ratios and unverified retirements. `--dry-run` reports changes without writing or publishing.
- Custom content loader merging snapshot and overlay; Zod schemas for `pieces` and `collections` (with `careVerified`, `sortOrder`, `imageRoles`).
- `npm run new-piece <listingId>`.
- Until the API key is approved: **8 fixture pieces from the PDF** with generated 3:2 placeholder images, including one sold-out.
- Collection files for mugs, cups and plates: intros, 5-section buying guides, 4-5 FAQs each. The Mugs copy is from the PDF. **I write original Cups and Plates copy.**
- **Done when:** `astro check` passes and a throwaway page lists every merged piece with its state.

### Phase 4: Layout and global components
- `BaseLayout.astro`: unique title and description per route, canonical, Open Graph, JSON-LD slot.
- `Header.astro` with a logo placeholder until you send the file, `aria-label="Karaft Art home"`, nav, current-page underline, `Visit Etsy Shop ↗`. Mobile menu uses the native Popover API (or `<details>`), 56 px rows, logo visible, focus returns to the toggle on close.
- `Footer.astro` (3 columns, tagline, bottom line, plus Etsy's required trademark notice in small text, worded exactly as in section 1 of the API terms) and `Breadcrumb.astro`.
- **Done when:** header and footer match PDF p.3 / p.4 and the menu works by keyboard alone.

### Phase 5: Components
- `ProductCard` (hover swap, sold-out state), `FaqAccordion` (native `<details>`), `MediaGallery` (no-JS controls for available media), `CareStrip` (verified flags), `PairsWith` (3-up desktop, native horizontal scroll at 390 px), `JsonLd`.
- **Done when:** a sandbox page shows every state from PDF p.11.

### Phase 6: Pages
1. `CollectionLayout.astro`, then `/mugs/`, `/cups/`, `/plates/` (available first, sold-out last).
2. `/pieces/[slug]/` including the sold-out variant. This is the main landing page from Instagram and search.
3. Home (one eager hero image, all others lazy).
4. Studio & Care.
5. 404.
- **Done when:** each page matches its PDF board at both widths (side-by-side screenshots against the rendered PDF pages).

### Phase 7: SEO and performance
- One `H1` per page (scripted check), unique titles and descriptions, canonical, `Product` JSON-LD with an `Offer` only when a current public price exists, `FAQPage` on collections, and `Organization` on home. Purchasable offers use the verified Share & Save URL. Structured data matches the price and state visitors see.
- Sitemap, `robots.txt`, favicons, default OG image.
- **Done when:** Lighthouse mobile is at or near 100 in all four categories and CLS is 0.

### Phase 8: Automation, QA and launch
- Implement the production workflow, private release storage, freshness check, editorial fallback and independent monitoring. Confirm the host (D5) before provisioning.
- Accessibility: keyboard walk-through of every route, axe scan.
- No horizontal overflow at 390 px; gallery, menu and FAQ work with JavaScript off.
- Validate the production candidate. Fail on placeholder media or price, a purchasable piece without a current price or verified purchase link, a never-verified overlay ID, or a snapshot at least six hours old. Verify the care claims wherever they appear, including specifications and story text.
- Validate JSON-LD in Google's Rich Results Test, test the Buy button inside Instagram's in-app browser on a phone (only you can do this), submit `/sitemap-index.xml`.
- Configure DNS, HTTPS and the `www` redirect. Set long caching for site-owned fingerprinted assets only. Verify that all Etsy-derived outputs use guarded routes.

#### Launch acceptance checks

| Blocker | Pass condition |
| :--- | :--- |
| Live freshness | With CI off, advance a staging clock to six hours and request warm catalog routes, direct media URLs, posters, and social images. Catalog routes return the editorial fallback and guarded media is unavailable. Studio and the shop link still work. Repeat with an unreadable freshness record, then verify recovery after a full sync. |
| Deployment retries | Force an upload or publication failure after a price change. Rerun with the same Etsy data and confirm the price reaches production. Also verify an overlay-only change deploys, a failed or partial sync leaves the previous deadline in force, and an unchanged successful sync extends it without rebuilding. |
| Sold-out archive | Starting with empty caches, publish a known sold-out piece from the seed and confirm Sold Out and View Similar. Test a missing public price, a temporary API error, an invalid new overlay ID, and a confirmed retirement. Confirm the retired slug still redirects after a subsequent release. |
| Share & Save | Test the automatic link source if confirmed, a seller-supplied override, and a listing with neither source. Confirm production rejects the missing link and each live CTA opens the matching listing. Test the buy flow from Instagram's in-app browser. |

---

## 6. Decisions

| # | Decision | Status |
| :-- | :--- | :--- |
| D1 | Saucers under Plates | **Decided** (default) |
| D2 | System font stack, optional self-hosted fonts later | **Decided** (default) |
| D3 | Currency | Use `price.currency_code` for the displayed listing price. Etsy determines the buyer's final amount. Verify the live currency in Phase 1. |
| D4 | "Made to order" in structured data | Made-to-order uses `https://schema.org/MadeToOrder`. Available pieces use `InStock`. Accuracy over rich-result eligibility. |
| D5 | Hosting | **Proposed** — Cloudflare Workers with a private R2 bucket for Astro release bundles and the production record. Choose this or an equivalent host with request-time expiry and private release storage before Phase 8. |
| D6 | No on-site analytics | **Decided** (default) |
| D7 | Subtitle and tagline on mobile | **Decided** |

## 7. Editorial photo roles

Photo rank defaults to front → rim → base → lifestyle. Store role overrides by Etsy image ID when the listing uses a different order.

## 8. What I need from you, in order

1. **Now:** register an Etsy **seller app**. Keep the keystring and shared secret for a local `.env` file, never in chat or git.
2. **When registering the app:** describe the purpose as "displays my own shop's listings on my website, every buy button links to the Etsy listing". Etsy approves the stated purpose, and any later change needs approval too.
3. **For Phase 1** — Supply a known sold-out listing ID and the IDs of existing sold-out pieces to seed. Confirm Share & Save enrollment. The shop link and one listing example are available for the API comparison. Collect additional links only after the comparison identifies what the sync can resolve.
4. **For content review** — Supply the logo, two studio photos, per-piece category and specifications, and verified fulfillment and care claims. Draft story copy for your approval.
5. **Before Phase 8** — Confirm hosting (D5).
