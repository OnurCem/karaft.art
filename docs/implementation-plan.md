# Karaft Art: Implementation Plan (rev. 2)

Static Astro site for `https://karaft.art`. Every buy action goes to Etsy. No cart, checkout, blog, newsletter, accounts or search.

Sources: `Karaft Art - Design Handoff.pdf` (12 pages) and `karaft_art_claude_code_handoff.md`.

**Status:** plan only, no implementation started.

**What changed since rev. 1:**
- All listing data, photos and videos now come from the **Etsy Open API**, not hand-written files.
- Active **and sold-out** listings are published. Sold-out ones are tagged.
- Stock, price and availability refresh on a **schedule**.
- The problems found in the first read are fixed in the design (section 4), not left as open questions.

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
| **Etsy API** (synced) | title, price, currency, stock, state (active / sold-out), listing URL, images (+ alt text, dimensions), video (+ poster), tags, `when_made` (for "made to order"), description | `data/etsy/snapshot.json` + downloaded media, **both kept in the CI cache, not in git** (Etsy terms, section 3a) |
| **Overlay** (hand-written, in git) | category, glaze, short spec line, story paragraphs (original SEO copy), specs table, care flags + `careVerified`, `pairsWith`, `featured`, `sortOrder`, optional image-role order, optional Share & Save URL | `src/content/pieces/<slug>.md` |

How it works:
- A **custom Astro content loader** reads the snapshot and the overlay and builds one `pieces` entry per listing that has an overlay. Collection pages, product pages and structured data read only that merged entry.
- The **slug is the overlay filename** and holds the Etsy listing ID. The URL never changes if the Etsy title changes, which protects SEO.
- A listing **with no overlay is not published.** The sync prints "new listings without an overlay". `npm run new-piece <listingId>` scaffolds one from API data. This stops half-empty pages and unverified claims going live by accident.
- Care claims (food safe, lead-free, microwave, dishwasher) are **never inferred from Etsy text.** They come from the overlay and only render when `careVerified: true`.
- The **snapshot** is cached between CI runs, not committed. Git history would keep Etsy listing data forever, and Etsy's terms forbid storing it longer than reasonably necessary. A build may reuse a cached snapshot only if it is under 6 hours old; the sync prints a readable diff of every price or stock change in the run log instead.

### How the sync reads Etsy (checked against Etsy's API spec via the Etsy MCP server)

No Etsy login (OAuth) is needed. Only the app's API key header is required, which Etsy formats as `x-api-key: <keystring>:<shared_secret>`, so both values are secrets.

1. **Discover active listings:** `findAllActiveListingsByShop` (`GET /v3/application/shops/{shop_id}/listings/active`). Needs the API key only. Paginated.
2. **Fetch everything we know about:** `getListingsByListingIds` (`GET /v3/application/listings/batch`, up to 100 IDs per call, API key only) with `includes=Images,Videos`. The ID list is the active IDs, plus every listing ID named in an overlay file, plus every ID in the last snapshot.
   - Etsy's docs say this endpoint omits only **inactive, draft and expired** listings for non-owners. **Sold-out listings are therefore returned with `state: sold_out`**, which is how sold-out pieces stay on the site without OAuth.
   - An ID missing from the response has been deleted, deactivated or expired: the piece is hidden and redirected (see "Sold-out behaviour").
3. About 2-3 requests per sync for under 25 listings, far below any rate limit.

`getListingsByShop` (the endpoint the dev handoff names) is **not used**: it needs OAuth with `listings_r` for every state, including active.

**Confirm with one real call in Phase 1:** a sold-out listing really comes back from the batch endpoint, and whether its `price` is returned (Etsy's field note says "sold product listings are private"). If the price is hidden, sold-out pages keep the last price from the snapshot or show no price.

### Field mapping

| Site field | Etsy source (field names from the API spec) |
| :--- | :--- |
| `title`, `description` | `title`, `description` |
| `price`, `currency` | `price` (`amount` / `divisor`, `currency_code`). Optional `currency=USD` gives a `converted_price`. Optional `buyer_country` gives `buyer_price` with active promotions (sale price) |
| `availability` | `state: sold_out` → `sold_out`; `state: active` + `when_made: made_to_order` → `made_to_order`; `state: active` + `quantity` > 0 → `in_stock` |
| `images[]` | `images[]` sorted by `rank`: `url_fullxfull` (up to 3000 px), `full_width`, `full_height`, `alt_text`, `listing_image_id`, `hex_code` (usable as a placeholder colour while loading) |
| `video` | `videos[0]` when `video_state: active`: `video_url`, `thumbnail_url`, `width`, `height`, `video_id` |
| `etsyUrl` | `url` |
| `etsyShareSaveUrl` | overlay value if present, else `url`. **There is no Share & Save endpoint in the API**, so these links must be copied from Shop Manager |
| Weight, dimensions | `item_weight` + `item_weight_unit`, `item_length` / `item_width` / `item_height` + `item_dimensions_unit`, used when the overlay leaves them empty |
| Capacity, clay and firing, glaze, care claims | overlay only (not in the API) |
| Category hint for `new-piece` | `taxonomy_id`, `shop_section_id`, `tags` |

### Sold-out behaviour

- **Published states:** `active` and `sold_out`. Draft, inactive and expired listings are hidden.
- **Cards and pages:** show a plain-text `Sold Out` label (not colour alone) in the accessible dark rust. The product page stays live, replaces `Buy on Etsy ↗` with `View Similar →` (PDF p.11), and emits `OutOfStock` structured data.
- **Ordering:** in each collection grid, available pieces first, then sold-out. The "3 pieces" count includes both.
- **Home "Fresh from the kiln":** only available pieces.
- **Pairs well with:** sold-out pieces are skipped and the row is topped up from the same category.
- **A listing that disappears from Etsy entirely** (deleted, deactivated): its page is dropped on the next sync, and a redirect to its category is generated for the host.

### Media

- The sync downloads each image and video into a build cache keyed by Etsy's image ID. Astro's `<Image />` then optimises, resizes and sets explicit width/height, which keeps layout shift at zero and avoids hotlinking Etsy's CDN.
- **Roles** (`front`, `rim`, `base`, `lifestyle`) come from image order: 1 = front, 2 = rim, 3 = base, 4 = lifestyle. The overlay can override the order per piece. Etsy photo order must therefore follow that convention.
- A build check **warns when an image is not 4:3** (±2%), because the design says "no product crop".
- **Alt text:** Etsy's `alt_text` if set, otherwise generated from title + role. The sync reports listings missing alt text.
- Hero, studio-teaser and Studio & Care photos are **not listing photos.** The hero reuses a featured piece's lifestyle image. The two studio photos must be supplied (see section 8).

### Periodic refresh

- A **GitHub Actions workflow** on an **hourly** cron (plus manual trigger) runs sync → compares the snapshot → **builds and deploys only if something changed**.
- Etsy's terms require listing content to be **at most 6 hours behind Etsy** (section 3a). Hourly runs give five retries inside that window if Etsy or GitHub has an outage. That is about 70 API calls a day.
- **If the sync keeps failing**, the workflow fails loudly and you get GitHub's failure email. After 5 hours without a successful sync it opens a GitHub issue, so a stale site is never silent.
- Hourly runs also keep the app from counting as dormant (Etsy may suspend apps with no successful call for 6 months).
- **Cost:** the repo is public, so standard GitHub-hosted runners are free with no minute cap. If it ever becomes private, the GitHub Free allowance (2,000 minutes a month) still covers it: ~720 short sync runs (each job is billed as at least 1 minute) plus a few builds a day comes to about 1,000 minutes. That holds only if the sync job stays lean: a dependency-free Node script, and `npm ci` plus the build only when something changed.
- **Media cache:** GitHub's Actions cache allows 10 GB per repo and evicts entries unused for 7 days. Hourly runs keep it warm, and under 25 listings of photos fit easily.
- **60-day rule:** GitHub disables scheduled workflows in public repos after 60 days without repository activity. Sync runs don't commit (the snapshot stays out of git), so they don't count as activity. Mitigation: a monthly step that re-enables the workflow through the GitHub API, or let a Cloudflare Worker cron trigger the workflow through `workflow_dispatch` (Workers' free plan includes cron triggers).
- Scheduled runs can start late at busy times. Schedule at an odd minute (for example `17 * * * *`); the 6-hour window absorbs any delay.
- The Etsy keystring, shared secret and shop ID are repository secrets and never enter the repo.
- **Optional later: near-instant updates through Etsy webhooks.** Etsy sends `listing.updated` (title, description, images, state), `listing.deleted`, `inventory.updated` (price, state) and `inventory.out_of_stock`. A small function on the host would check the webhook signature and trigger a rebuild, with the cron kept as a safety net. Setting up webhooks needs a one-time OAuth token and a public HTTPS endpoint. Etsy's guide says webhooks work for personal and commercial apps but does not mention seller apps, so confirm that first.
- Staleness is normally under an hour. Every page already tells visitors that Etsy has the live price and stock, and the real purchase happens there.
- Scheduled workflows can be auto-disabled after long repository inactivity. The plan includes a monthly keep-alive and a visible "last synced" line in the workflow summary.

---

## 3. Etsy API risks

Checked against Etsy's API spec and guides through the Etsy MCP server.

| # | Question | Answer | Status |
| :-- | :--- | :--- | :--- |
| R1 | Do sold-out listings need OAuth? | Not with the batch endpoint, which omits only inactive, draft and expired listings for non-owners (section 2). `getListingsByShop` would need `listings_r` for every state, so we avoid it. | **Resolved on paper.** One real call in Phase 1 must show a sold-out listing coming back, and whether its price is included. |
| R2 | OAuth tokens in CI | Not needed for the sync. Only relevant if we add webhooks later (access token 1 hour, refresh token 90 days, rotation still ambiguous in Etsy's docs: store the newest refresh token after every refresh to be safe). | **Avoided** |
| R3 | **Etsy API terms**: storing listing data and media, data age, attribution | Read on 3 Dec 2026 (terms last updated 5 Nov 2026). See section 3a. | **Resolved** |
| R4 | Share & Save links through the API | No endpoint exists in the API spec. | **Resolved:** optional per-piece overlay field, falling back to the listing `url`. |
| R5 | App approval and rate limits | Seller apps have a light approval. ~3 requests per sync is negligible. | **Low.** Register the seller app now. Development continues on fixtures meanwhile. |
| R6 | OAuth callback URL (only if OAuth is ever used) | Etsy requires an exact, pre-registered **`https://`** URL. `http://localhost` is rejected. | Register `https://karaft.art/oauth/callback` if the form asks for one. The authorisation code is readable from the browser address bar even before the site exists. |

---

### 3a. What Etsy's API Terms of Use require

Read in the built-in browser on 3 Dec 2026 (https://www.etsy.com/legal/api, last updated 5 Nov 2026). Paraphrased; section numbers refer to the terms.

| Term | What it means for this site | Where it lands in the plan |
| :--- | :--- | :--- |
| **Freshness (s.5, Display of Data):** listing content may be at most **6 hours** older than on Etsy; other Etsy content at most 24 hours. | Price, stock, title, photos must refresh well inside 6 hours. | Hourly sync, 6-hour staleness guard, failure alerts |
| **Storage (s.5):** don't cache or store Etsy content longer than reasonably necessary. | No Etsy data or media in git history. Drop media of removed listings. | Snapshot and media in the CI cache only; sync deletes unused media |
| **Trademark notice (s.1):** a fixed sentence saying "Etsy" is Etsy's trademark and that the app uses Etsy's API without Etsy's endorsement must be shown prominently. | Add it to the footer on every page. | Phase 4, `Footer.astro` |
| **Branding (s.1, s.5):** Etsy's marks must be less prominent than your own; no implied endorsement; don't copy Etsy's look and feel. | "Buy on Etsy ↗" as plain text is fine. No Etsy logo, no Etsy orange, no Etsy-like layout. The design already uses its own palette. | Design check in Phase 7 |
| **No circumventing checkout / diverting sales (s.5):** | The site never sells; every purchase goes to the Etsy listing. This matches the design. | Already the core of the design |
| **Minimum data (s.5):** request only what the app needs. | Only `includes=Images,Videos`. No shop, user, shipping or inventory data. | Section 2 |
| **App purpose approval (s.3):** Etsy approves the stated purpose and later changes. | Describe the site accurately when registering, and tell Etsy before adding webhooks or other new uses. | Section 8 |
| **Dormant apps (s.3):** no successful call for 6 months may lead to suspension. | Hourly sync avoids this. | Periodic refresh |
| **Credentials (s.2):** you are responsible for keeping the key secret; one key per app. | Secrets only in `.env` (local) and GitHub secrets. | Phase 1, Phase 8 |

Clauses written for apps other sellers use (support email, user terms and privacy policy, 30-day withdrawal notice) don't fit a site whose only API user is your own shop. Site visitors never touch the API. Worth confirming with Etsy in the app description if in doubt.

## 4. Problems from the first read, now fixed in the design

1. **Accent contrast.** `#A8553A` on Soft Clay `#F2EDE4` is 4.47:1, just below AA for small text (on Alabaster it is 4.92:1, fine). **Fix:** small accent text (the "Sold Out" label, eyebrows on clay bands) uses `--color-accent-hover` `#8E442C` (6.57:1 on Alabaster). Buttons and large text keep `#A8553A`. All other token pairs match the PDF.
2. **Astro 7 content layer.** Latest Astro is 7.4, and `src/content/config.ts` is the older layout. **Fix:** use the current content-config location and the custom loader API, confirmed against the Astro docs when scaffolding.
3. **Image schema.** Plain `src` strings would skip optimisation. **Fix:** media is downloaded locally and exposed through the content-collection `image()` helper.
4. **Unverified claims.** **Fix:** care claims render only when `careVerified: true` in the overlay. The launch checklist lists every piece where it is still false.
5. **Sold-out sync.** **Fix:** both states are fetched on purpose (section 2). A listing missing from a response is never silently marked sold out.
6. **Gallery without JavaScript.** **Fix:** radio inputs and labels, the five frames stacked, the checked one shown with `:has(:checked)`. It works without scripts and by keyboard, and the video keeps `preload="none"`.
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

### Phase 1: Etsy API check (small)
- You register an Etsy **seller app** and put the keystring, shared secret and shop ID in a local `.env` file that stays out of git.
- Two real calls, with responses saved (secrets stripped) as fixtures in `docs/etsy-api-notes.md`: `findAllActiveListingsByShop`, then `getListingsByListingIds` with `includes=Images,Videos` for an active **and a sold-out** listing.
- Confirm R1 (sold-out returned, price present or not) and note image ratios and alt-text coverage of the real photos.
- **Done when:** the fixtures exist and section 2 is confirmed or amended.

### Phase 2: Design foundation
- `tokens.css` with the exact tokens, `global.css` with reset, type scale as `clamp()`, 72 px / 20 px gutters, 24 px / 16 px gaps, focus ring, reduced-motion, 44 px hit areas.
- Primary button (52-56 px, rust, hover deep rust) and the darker-rust small-text utility.
- **Done when:** a temporary style-guide page matches PDF p.2 and the p.11 button states.

### Phase 3: Data pipeline and content model
- `scripts/sync-etsy.mjs`: fetch listings (both states), images, videos; write the snapshot; download media into the cache; print the new-listing / missing-alt-text / non-4:3 / vanished-listing report; `--dry-run` shows a diff and writes nothing.
- Custom content loader merging snapshot and overlay; Zod schemas for `pieces` and `collections` (with `careVerified`, `sortOrder`, `imageRoles`).
- `npm run new-piece <listingId>`.
- Until the API key is approved: **8 fixture pieces from the PDF** with generated 4:3 placeholder images, including one sold-out.
- Collection files for mugs, cups and plates: intros, 5-section buying guides, 4-5 FAQs each. The Mugs copy is from the PDF. **I write original Cups and Plates copy.**
- **Done when:** `astro check` passes and a throwaway page lists every merged piece with its state.

### Phase 4: Layout and global components
- `BaseLayout.astro`: unique title and description per route, canonical, Open Graph, JSON-LD slot.
- `Header.astro` with a logo placeholder until you send the file, `aria-label="Karaft Art home"`, nav, current-page underline, `Visit Etsy Shop ↗`. Mobile menu uses the native Popover API (or `<details>`), 56 px rows, logo visible, focus returns to the toggle on close.
- `Footer.astro` (3 columns, tagline, bottom line, plus Etsy's required trademark notice in small text, worded exactly as in section 1 of the API terms) and `Breadcrumb.astro`.
- **Done when:** header and footer match PDF p.3 / p.4 and the menu works by keyboard alone.

### Phase 5: Components
- `ProductCard` (hover swap, sold-out state), `FaqAccordion` (native `<details>`), `MediaGallery` (no-JS, five controls), `CareStrip` (only verified flags), `PairsWith` (3-up desktop, native horizontal scroll at 390 px), `JsonLd`.
- **Done when:** a sandbox page shows every state from PDF p.11.

### Phase 6: Pages
1. `CollectionLayout.astro`, then `/mugs/`, `/cups/`, `/plates/` (available first, sold-out last).
2. `/pieces/[slug]/` including the sold-out variant. This is the main landing page from Instagram and search.
3. Home (one eager hero image, all others lazy).
4. Studio & Care.
5. 404.
- **Done when:** each page matches its PDF board at both widths (side-by-side screenshots against the rendered PDF pages).

### Phase 7: SEO and performance
- One `H1` per page (scripted check), unique titles and descriptions, canonical, `Product` JSON-LD (Etsy URL, price, currency, availability incl. `OutOfStock`, no merchant return-policy fields), `FAQPage` on collections, `Organization` on home.
- Sitemap, `robots.txt`, favicons, default OG image.
- **Done when:** Lighthouse mobile is at or near 100 in all four categories and CLS is 0.

### Phase 8: Automation, QA and launch
- GitHub Actions: scheduled sync, change detection, build, deploy, keep-alive. Decide hosting (D5) first, because deploy method and redirect format depend on it.
- Accessibility: keyboard walk-through of every route, axe scan.
- No horizontal overflow at 390 px; gallery, menu and FAQ work with JavaScript off.
- Launch gate script: fails the production build when a published piece has a placeholder image or placeholder price, an overlay points to an unknown listing, or the snapshot is more than 6 hours old.
- Validate JSON-LD in Google's Rich Results Test, test the Buy button inside Instagram's in-app browser on a phone (only you can do this), submit `/sitemap-index.xml`.
- DNS for `karaft.art`, HTTPS, `www` redirect, long caching for `/_astro/*`.

---

## 6. Decisions

| # | Decision | Status |
| :-- | :--- | :--- |
| D1 | Saucers under Plates | **Decided** (default) |
| D2 | System font stack, optional self-hosted fonts later | **Decided** (default) |
| D3 | Currency | Default: show the shop's own currency (`price.currency_code`), which is what Etsy charges. If that isn't USD, the API's `currency` parameter can add an approximate USD price. Decide in Phase 1 once we see the real value |
| D4 | "Made to order" in structured data | Default `InStock`; revisit if you prefer `PreOrder` |
| D5 | **Hosting**: Cloudflare Pages is my recommendation (its functions can also receive Etsy webhooks later) | **Open**, needed before Phase 8 |
| D6 | No on-site analytics | **Decided** (default) |
| D7 | Subtitle and tagline on mobile | **Decided** |

## 7. Open question that changes the data model

Etsy photo order must follow front → rim → base → lifestyle for the gallery roles to come out right. If you would rather not control the order, I can read roles from a per-piece override in the overlay file. Both are supported; the default is the order convention.

## 8. What I need from you, in order

1. **Now:** register an Etsy **seller app**. Keep the keystring and shared secret for a local `.env` file, never in chat or git.
2. **When registering the app:** describe the purpose as "displays my own shop's listings on my website, every buy button links to the Etsy listing". Etsy approves the stated purpose, and any later change needs approval too.
3. **Later:** the logo file, two studio photos (wheel and workshop), and Share & Save URLs if you have them.
4. **Per piece:** category, glaze, specs and which care claims are verified. I will draft the story copy from Etsy's description for you to approve.
5. **Before Phase 8:** hosting choice (D5).
