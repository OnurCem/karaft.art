# Karaft Art — Screen flows

Sources: `design/source/Karaft Art - Design Handoff.pdf` (PDF p.N), `design/source/karaft_art_claude_code_handoff.md` (handoff md §N), `plan/implementation-plan-rev3.md`. Components and tokens: `design/components.md`. Rendered boards: `design/screenshots/source/pdf-p-NN.png`.

The site is a static catalog that hands buyers off to Etsy. There is no cart, checkout, account, search, blog or newsletter. Every purchase action leaves the site to the piece's verified Etsy Share & Save URL.

## 1. Primary user flows

```mermaid
flowchart LR
  IG[Instagram link / Google result] --> P[/pieces/slug/]
  H[/ Home] --> C[/mugs/ /cups/ /plates/]
  H --> P
  H --> S[/studio-and-care/]
  C --> P
  P -->|Buy on Etsy ↗| E[(Etsy listing)]
  P -->|Sold out: View Similar →| C
  P -->|Pairs well with| P
  P -->|Browse all category →| C
  S --> C
```

1. **Instagram / search landing → buy (primary).** Visitor opens `/pieces/[slug]/` on a 390px in-app browser → sees photo, title, price, availability and `Buy on Etsy ↗` above the fold → taps it → Etsy listing opens in a new tab.
2. **Browse → buy.** Home → `Explore the Collection` or a collection card → collection grid → product card → detail → Etsy.
3. **Sold-out recovery.** Detail page of a sold-out piece → `Sold Out` text + `View Similar →` → category collection page.
4. **Learn about care.** Home teaser `Visit the studio →` or nav → Studio & Care → nav to a collection.

## 2. Screens

Full mockups exist in the PDF for all four page templates at 1440 and 390, so no new HTML mockups are needed. Implementation is checked against those boards.

### 2.1 Home `/` (PDF p.3 desktop, p.4 mobile)
Purpose: introduce the studio and route visitors to collections and featured pieces.
Sections, top to bottom:
1. Header (active state: none).
2. Hero: eyebrow `SMALL-BATCH STONEWARE · IZMIR`; display H1 "Wheel-thrown stoneware for *everyday rituals.*" (italic part in Kiln Rust); subtext "Small-batch ceramic mugs, cups, and plates crafted in Izmir, Turkey."; primary button `Explore the Collection` (→ `/mugs/`); 4:3 hero image, eager + high fetch priority. Desktop: text left, image right. Mobile: text, button, then image.
3. `Shop by collection`: 3 collection cards (Mugs, Cups, Plates).
4. `Fresh from the kiln` on Soft Clay band: 6 product cards with `featured: true`, 3 columns desktop / 2 mobile.
5. Studio & Care teaser: 4:3 wheel photo + eyebrow `STUDIO & CARE`, H2 "Made slowly, used every day.", body, link `Visit the studio →`. 2 columns desktop, stacked mobile.
6. Footer.

### 2.2 Collection `/mugs/`, `/cups/`, `/plates/` (PDF p.5 desktop, p.6 mobile; Mugs is the shared template)
Purpose: list every piece in a category and rank for category searches.
1. Header (active: current category).
2. Breadcrumb `Home / Mugs`.
3. H1 (`Handmade stoneware mugs`), 2-sentence muted intro, divider, piece count (`3 pieces`).
4. Product grid, 3 columns desktop / 2 mobile, includes sold-out pieces.
5. Buying guide on Soft Clay: eyebrow, H2, 5 subsections in 2 columns (1 on mobile).
6. FAQ on Alabaster: H2 (`Mug FAQ`) left, 4–5 `<details>` items right; stacked on mobile.
7. Footer.
Copy: Mugs copy from PDF; Cups and Plates copy is original (plan Phase 3).

### 2.3 Product detail `/pieces/[slug]/` (PDF p.7 desktop, p.8 mobile)
Purpose: primary landing page; get the visitor to the Etsy listing with confidence.
Above the fold:
1. Header (active: piece's category). Breadcrumb `Home / Mugs / Speckled Latte Mug`.
2. Desktop: media gallery left (~55%), info column right. Mobile: gallery, then info.
3. Gallery: 4:3 main frame + 5 thumbnails (front, rim, base, lifestyle, video).
4. Info: H1 title; muted subtitle `Oat Speckle · 350 ml / 11.8 US fl oz`; price + availability pill; `Buy on Etsy ↗` (full width on mobile, 52–56px); micro-copy "Secure checkout & shipping handled via our Etsy shop."; divider; 1–2 sentence summary (desktop).
Below the fold:
5. `Story & feel` (2–3 paragraphs) left + `Specifications` table right; stacked on mobile.
6. Care strip on Soft Clay (verified flags only + "Handmade in Izmir, Turkey").
7. `Pairs well with`: 3 cards; horizontal scroll on mobile; `Browse all [category] →`.
8. Footer.

### 2.4 Studio & Care `/studio-and-care/` (PDF p.9 desktop, p.10 mobile)
Purpose: trust, process and care guidance.
1. Header (active: Studio & Care). Breadcrumb `Home / Studio & Care`.
2. Eyebrow `IZMIR, TURKEY`, H1 `Studio & care`, 4:3 studio photo.
3. Two-column narrative: `From the wheel to the kiln` and `Clay, glaze & food contact` (stacked on mobile).
4. Soft Clay band `Caring for stoneware`: 3 columns — Dishwasher, Microwave, Everyday care (stacked on mobile).
5. Footer.

### 2.5 Secondary screens (no mockup; build from components)
- **404 page:** header, H1 "This piece isn't here", one muted line, links to the three collections and Home, footer. Returns HTTP 404.
- **Retired piece route:** follows plan sold-out/retirement rules (plan §2 and §4); if a route is removed, redirect per the plan's route history rather than a designed page.
- **Temporary style-guide page (Phase 2 only):** shows tokens and p.11 states for conformance; not linked or indexed.

## 3. States per screen

The site is static: there are no runtime loading or form error states. States come from data at build time.

| Screen | Empty | Loading | Error / edge |
|---|---|---|---|
| Home | `Fresh from the kiln` with < 6 featured pieces: render only what exists; hide the band if 0. | None (static). Hero image eager; all others lazy with fixed 4:3 dimensions so nothing shifts. | Missing image: build fails (plan requires media for every published piece). |
| Collection | 0 pieces: keep H1, intro, guide and FAQ; replace grid with muted line "New pieces are on the wheel. Visit our Etsy shop ↗". Count reads `1 piece` / `N pieces`. | None. | Sold-out pieces stay in the grid with `Sold Out`. |
| Product detail | Fewer than 5 media: show only available thumbnails; hide the thumbnail row if 1. No video: no video thumb. No `pairsWith`: hide the section. Unverified care flags: omit that item. | Video loads only on selection (`preload="none"`, poster shown). | Sold out: `Sold Out` in rust, `View Similar →` to category, no pill; price shown only if fresh (plan §2). No verified Share & Save link in production: build fails (plan). |
| Studio & Care | — | None. | — |
| Mobile menu | — | — | Escape closes; focus returns to toggle. |

## 4. Responsive behaviour
Two designed widths: 1440 and 390. Between them, fluid type via `clamp()`, gutters interpolate 20→72px, product grid switches 2→3 columns at ≥ 900px (designer default; no breakpoint given in PDF). No horizontal overflow at 390 except the intentional `Pairs well with` scroll row.

## 5. Accessibility checklist
- One H1 per page; headings in order.
- All text pairs use the verified contrast pairs in `components.md`.
- Visible focus ring on every interactive element; logical tab order; skip link to main content.
- Mobile menu: `aria-expanded`, Escape to close, focus return.
- Gallery thumbnails: buttons with labels ("Show rim view", "Play video"), selected state via `aria-pressed`; works without JS.
- Descriptive alt text for every product image; decorative care-strip icons `aria-hidden`.
- External links announce new tab (visually `↗`, plus visually hidden "(opens in new tab)").
- Hit areas ≥ 44px.
