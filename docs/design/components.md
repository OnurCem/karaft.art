# Karaft Art — Design tokens and components

Source of truth: `design/source/Karaft Art - Design Handoff.pdf` (cited below as "PDF p.N") and `design/source/karaft_art_claude_code_handoff.md` (cited as "handoff md §N"). Rendered PDF pages for side-by-side checks: `design/screenshots/source/pdf-p-NN.png`.

PDF page map: p.1 index · p.2 design tokens · p.3/p.4 Home 1440/390 · p.5/p.6 Collection (Mugs) 1440/390 · p.7/p.8 Product detail 1440/390 · p.9/p.10 Studio & Care 1440/390 · p.11 component states · p.12 Astro handoff notes.

Implementation: native CSS custom properties in `src/styles/tokens.css` (plan Phase 2). Concept photos and sample listing data in the PDF are placeholders only.

Approved change (2026-12-30, Onur): the PDF boards and handoff md show 4:3 media; the media frame is now 3:2 to match the real Etsy photos. For conformance, the media ratio intentionally differs from the boards. The footer also intentionally differs from the boards to meet Etsy compliance items C-01 and C-04 (see Footer). Everything else in the boards still applies.

## 1. Tokens (PDF p.2, handoff md §2)

### Color
| Token | Value | Name | Use |
|---|---|---|---|
| `--color-bg` | `#FAF8F5` | Warm Alabaster | Page background |
| `--color-surface` | `#F2EDE4` | Soft Clay | Bands: "Fresh from the kiln", buying guide, care strip, footer; letterbox background of media frames |
| `--color-text` | `#1F1D1A` | Deep Charcoal | Headings, body, focus ring |
| `--color-muted` | `#6B655E` | Warm Stone Gray | Metadata, intros, breadcrumbs, "In Stock" on cards |
| `--color-accent` | `#A8553A` | Kiln Rust | Primary button, eyebrows, active nav, hover titles, "Sold Out" |
| `--color-accent-hover` | `#8E442C` | Deep Rust | Primary button hover |
| `--color-on-accent` | `#FFFFFF` | White | Text on primary button |
| `--color-border` | `#E4DDD3` | Subtle Sand | Dividers, table rules, menu rows, FAQ rules |
| `--color-stock-text` | `#4F6047` | Olive | Availability pill text (detail page) |
| `--color-stock-bg` | `#E8ECE2` | Pale Olive | Availability pill background |

Verified contrast (PDF p.2): Charcoal/Alabaster 15.86:1 · Stone Gray/Alabaster 5.43:1 · Stone Gray/Clay 4.94:1 · White/Kiln Rust 5.22:1 · White/Deep Rust 6.97:1 · Olive/Pale Olive 5.66:1. All pass WCAG AA for body text. Do not introduce other text/background pairs without checking ≥ 4.5:1. No Etsy orange anywhere (plan §3a).

### Typography
- `--font-serif`: `"Baskerville", Georgia, serif` — Regular + Italic. Headings, card titles, menu rows.
- `--font-sans`: `"Avenir Next", system-ui, -apple-system, BlinkMacSystemFont, sans-serif` — Regular + Demi Bold. Body, labels, buttons.

| Role | Desktop 1440 (size / line) | Mobile 390 (size / line) | Font |
|---|---|---|---|
| Display (Home hero H1) | 84–92 / 78–90 | 52–58 / 50–58 | Serif |
| Page title (H1) | 72–78 / 72–80 | 43–57 / 44–60 | Serif |
| Section title (H2) | 53–60 / 56–64 | 39–46 / 42–48 | Serif |
| Card title (H3) | 30 / 34 | 23 / 25 | Serif |
| Body | 16–20 / 24–30 | 16–17 / 24–25 | Sans |
| Labels & metadata | 12–15 / 18–22 | 12–15 / 18–22 | Sans |

Use `clamp()` between the mobile and desktop values. Note: handoff md writes Display as `clamp(52px, 6vw, 92px)`; PDF p.2 says 84–92 at desktop. 6vw at 1440 = 86.4px, inside the PDF range, so the clamp is conformant. Eyebrows (e.g. `SMALL-BATCH STONEWARE · IZMIR`, `MUG BUYING GUIDE`) are uppercase sans labels in Kiln Rust with letter-spacing.

### Spacing, layout, shape
- Spacing scale: `4, 8, 12, 16, 20, 24, 32, 48, 64, 72, 96` px (`--space-1` … `--space-11`). No other values.
- Page gutters: 72px at 1440 · 20px at 390. Grid gaps: 24px desktop · 16px mobile.
- Radii: 0px media and cards · 2px controls · 4px focus ring.
- Shadows: none. The design is flat; separation comes from surface color and 1px `--color-border` rules.
- Controls: 44px minimum hit area; primary buttons 52–56px tall.
- Media: `--media-aspect: 3 / 2` everywhere (photos and video), natural colour, no product crop. Every media frame uses `aspect-ratio: var(--media-aspect)`: Home hero, product cards (including hover images), collection cards, gallery main frame and thumbnails, "Pairs well with", Home studio teaser, Studio & Care photos and video. `--media-aspect` is the existing token in `src/styles/tokens.css`; do not add a second ratio token.
- Containment: photos that are not 3:2 are shown whole inside the 3:2 frame at their natural ratio, centered (`object-fit: contain; object-position: center`), on a `--color-surface` (`#F2EDE4`) letterbox background; never cropped or stretched. Video and video posters follow the same rule. All current Etsy videos are 2:1 (2880×1440). Using `contain` for every photo and video, including 3:2 ones, gives the same result everywhere.
- Image dimensions: every image and video sets explicit `width` and `height` (for example `width="1200" height="800"` for a 3:2 image) and fills a frame with fixed 3:2 dimensions (`inline-size: 100%; block-size: 100%`, overriding the reset's `block-size: auto`), so nothing shifts while loading. Non-3:2 images may keep their natural `width` and `height`; their frame is still 3:2. Resize only proportionally and never crop to the frame. For the ratio-mismatch report, treat ratios within 0.01 of 1.5 as 3:2 (pixel rounding, for example 2353×1569).
- Grids: product grid 3 columns at 1440, 2 at 390.

### Focus and motion (PDF p.11)
- `:focus-visible { outline: 2px solid #1F1D1A; outline-offset: 4px; }` on links, buttons, gallery thumbnails, `<summary>`, menu toggle.
- Image swap on cards only inside `@media (hover: hover) and (pointer: fine)`.
- Respect `prefers-reduced-motion`: no transitions beyond color changes.

## 2. Components

States listed are the only ones designed. Disabled states are not used anywhere in the design (there are no forms); do not invent them.

### Button — primary (PDF p.11 "Primary action")
- Fill `--color-accent`, text `--color-on-accent`, sans, radius 2px, height 52–56px, horizontal padding ~48px desktop; full width on mobile product page.
- Labels: `Buy on Etsy ↗` (external, `target="_blank" rel="noopener"`), `Explore the Collection`, `View Similar`.
- States: **default** · **hover** fill `--color-accent-hover` · **keyboard focus** standard focus ring (charcoal, 4px offset, visible around the button).

### Text link with arrow
- Sans, Kiln Rust or charcoal. `→` for internal (`Visit the studio →`, `Browse all mugs →`), `↗` for external (`Visit Etsy Shop ↗`, `Instagram ↗`, `Etsy Shop ↗`).
- Hover: underline or color shift to `--color-accent-hover`. Focus: ring.

### Header / navigation (PDF p.3, p.5, p.7, p.11)
- Desktop: logo left [Karaft Art's own `kARafT` mark (as used on the Etsy storefront), no Etsy logo; link `aria-label="Karaft Art home"`], centered links `Mugs · Cups · Plates · Studio & Care`, right `Visit Etsy Shop ↗`. Bottom rule `--color-border`.
- Active page link: Kiln Rust text with a short rust underline (PDF p.5/p.7). Use `aria-current="page"`.
- Mobile (390): logo + menu toggle. Open panel (PDF p.11): logo stays visible, close `×` button, serif rows `Mugs, Cups, Plates, Studio & Care` each 56px tall with right `→` and 1px border separators, then `Visit Etsy Shop ↗` in rust. Closing returns focus to the toggle. Toggle has `aria-expanded` and `aria-controls`. Native `<details>`-based panel is acceptable (PDF p.12).

### Footer (PDF p.3, p.7; updated for C-01, C-04, C-10)
- Shared footer on **every page template**: Home, Collection, Product detail, Studio & Care, Terms, Privacy, 404, the editorial fallback, and temporary internal pages.
- `--color-surface` background. Three columns: logo + "Handmade stoneware from Izmir, Turkey." · `EXPLORE` (Mugs, Cups, Plates, Studio & Care) · `FIND THE STUDIO` (`Instagram ↗`, `Etsy Shop ↗`). The logo is Karaft Art's own `kARafT` mark (as used on the Etsy storefront), no Etsy logo. Column labels are rust uppercase eyebrows.
- **Etsy trademark notice (C-04):** directly below the three columns, separated from them by 32px and a 1px `--color-border` top rule with 24px padding above the text. Render it as its own full-width, left-aligned paragraph, before the bottom line:
  > The term 'Etsy' is a trademark of Etsy, Inc. This Application uses Etsy's API, but is not endorsed or certified by Etsy.
  Use this exact wording from section 1 of the Etsy API terms (`research/etsy-compliance.md` R-04; plan §3a), without paraphrasing. Sans, regular, body-small **16px / 24px** at every width, `--color-text` (#1F1D1A) on `--color-surface` (#F2EDE4): **14.42:1**, well above 4.5:1. This is the minimum body size in the existing type scale.
- All other footer text (tagline, column labels, navigation and legal links, bottom line) is sans 14–16px, so the trademark notice is not smaller than any other footer text; the logo itself is the larger brand mark. The notice also has higher contrast than every other footer text colour: `--color-muted` is 4.94:1 on `--color-surface`. Never use muted colour, reduced opacity, smaller type, truncation or a collapsed element for the notice; let it wrap freely.
- **Bottom line (C-01):** 16px below the notice. `Karaft Art · Izmir, Turkey` on the left in `--color-text`, and on the right a `<nav aria-label="Legal">` with `Terms` (→ `/terms/`) and `Privacy` (→ `/privacy/`). Legal links are the same sans 16px / 24px, `--color-text`, underlined, 24px apart; each is an internal same-tab link with a minimum 44 × 44px hit area. States: **default** · **hover** `--color-accent-hover` (5.98:1 on `--color-surface`) · **keyboard focus** standard focus ring · **current page** `aria-current="page"` and sans Demi Bold. Do not use `--color-accent` for these links: it is only 4.47:1 on `--color-surface`.
- Mobile: columns stack; the notice wraps across the full width; the bottom line stacks the studio line above the legal links.

### Branding: logo, favicon and OG image (C-10)
- The header logo (desktop and mobile), footer logo, favicon set and every OG image use only Karaft Art's own `kARafT` mark (as used on the Etsy storefront), no Etsy logo. Never use an Etsy logo, Etsy-like lettering or mark, Etsy orange or any Etsy-like look. Until Onur supplies the logo file, the placeholder is the plain text `Karaft Art` in the site's serif font.
- **Favicon:** square icons (ICO, SVG and Apple touch icon) with Karaft Art's own mark, or its initial `K` from that mark when the full word is illegible at 16px. Use `--color-text` on `--color-bg`, with square corners. Check legibility at 16 × 16 and 32 × 32px.
- **Default OG image:** 1200 × 630px (social preview format, separate from the 3:2 site media frames), `--color-bg` background, Karaft Art's own mark in the dominant position, with "Handmade stoneware from Izmir, Turkey." and `karaft.art` in `--color-text` or `--color-muted`. Optional imagery is Karaft Art's own studio photography. Default OG alt text: `Karaft Art — handmade stoneware from Izmir, Turkey`.
- Page-specific OG images (for example a product photo, subject to the plan's freshness rules) follow the same rule: any branding added to them is Karaft Art's own mark only, and no Etsy branding is added.

### Breadcrumb
- Muted sans label size, `/` separators: `Home / Mugs / Speckled Latte Mug`. Last item is current page (`aria-current="page"`, not a link). `<nav aria-label="Breadcrumb">`.

### Product card (PDF p.3, p.5, p.11)
- Whole card is one link to `/pieces/[slug]/`. 3:2 image frame (radius 0; both the default and hover image follow the containment rule), serif card title, muted `350 ml · Oat Speckle` line, then price (sans, demi bold) + availability text.
- Availability on cards is plain text, not a pill: `In Stock` / `Made to Order` in muted; `Sold Out` in Kiln Rust.
- States: **default** · **hover** (pointer only): image swaps to the second photo (rim/detail), title turns Kiln Rust with a trailing `→` · **focus**: ring around the card link · **sold out**: same layout, `Sold Out` in rust, card stays linked.

### Collection card (Home "Shop by collection", PDF p.3)
- 3:2 image frame, with the card on `--color-bg` (the image frame itself uses `--color-surface` for containment), title at bottom with `→`. Hover: title rust. Three across desktop; stacks on mobile.

### Availability pill (product detail, PDF p.7)
- `• In Stock on Etsy`, Olive text on Pale Olive, small label size, radius 2px. Made-to-order uses the same pill with its own label. Sold out uses no pill: `Sold Out` text in Kiln Rust (PDF p.11).

### Media gallery (PDF p.7, p.8, p.12)
- 3:2 primary frame + 5 thumbnail buttons in a row: front, rim, base, lifestyle, video (video thumb shows a play icon). Each thumbnail is a 3:2 frame with the same containment rule.
- Selected thumbnail: visible border/outline (thin charcoal) so it is not conveyed only by image. Thumbs are buttons with descriptive `aria-label`, min 44px hit area.
- Video: native `<video controls preload="none">`, loaded only when selected. Plays in the same 3:2 frame; the video and its poster are contained and centered on `--color-surface`, never cropped. Every asset reachable without JS.

### Specifications table (PDF p.7)
- Two columns: label (sans demi bold) and value (sans regular), 1px `--color-border` rules between rows. Rows: Capacity, Diameter × height, Weight, Clay & firing, Glaze, Care. Show units in metric and US (e.g. `350 ml / 11.8 US fl oz`).

### Care strip (PDF p.7)
- `--color-surface` band, up to 4 items in a row, each a line icon (rust) + short label: Food safe, Microwave safe, Dishwasher friendly, Handmade in Izmir, Turkey. Render only flags verified true. Wraps to 2×2 on mobile.

### FAQ accordion (PDF p.5, p.11)
- Native `<details>/<summary>`. Question sans demi bold with chevron at right (down closed, up open); answer muted body. 1px border between items. Desktop layout: section title (`Mug FAQ`) in left column, list in right column; mobile stacks.
- States: closed · open · focus ring on `<summary>`.

### Buying guide block (PDF p.5)
- `--color-surface` band, rust eyebrow (`MUG BUYING GUIDE`), H2 (`Find your daily mug`), 5 subsections (serif subheading + body) in 2 columns desktop, 1 column mobile.

### Section header
- Optional rust eyebrow + serif H2, left aligned, `--color-text`.

### Related row ("Pairs well with", PDF p.7/p.8)
- 3 product cards in a row on desktop, each with a 3:2 image frame; on 390 a native `overflow-x: auto` horizontal scroll row, plus `Browse all [category] →` link. No carousel JS.

## 3. Designer decisions (not explicit in the PDF)
Small gaps filled so implementation is unambiguous. Change only via decision log.
1. Made-to-order on the detail page uses the same olive pill with the label `• Made to Order on Etsy`; the CTA stays `Buy on Etsy ↗`.
2. Selected gallery thumbnail: 1px charcoal border plus `aria-pressed="true"` (PDF shows a framed thumb; exact weight not specified).
3. No box shadows and no disabled button state anywhere.
4. Card hover uses a color transition ≤150ms; image swap is instant. Both disabled under `prefers-reduced-motion`.
5. Media ratio (approved by Onur, 2026-12-30): all media frames are 3:2 (`--media-aspect: 3 / 2`) instead of the PDF's 4:3, because 107 of 154 live Etsy images are 3:2 and only about 27 are 4:3. Non-3:2 photos and video are contained, centered, on `--color-surface` (#F2EDE4), never cropped. Conformance checks expect 3:2; all other details of the PDF boards still apply.
6. Footer and branding (2026-12-30, Etsy compliance C-01, C-04, C-10): the trademark notice is its own 16px line in `--color-text`, above the bottom line that holds the studio location and the `Terms` and `Privacy` links. All brand assets use only Karaft Art's own mark. Legal pages use the shared layout in `design/flows.md` §2.5.

### Media frame implementation note (2026-12-30, from T-001b review)
`.media-frame` contains direct `img`/`video` children correctly. When Astro's `<Picture />` wraps the image in `<picture>`, the frame grows to the image's own ratio. Media components (T-012, T-014, T-019) must either render a direct `<img>`/`<Image />` child, or extend `.media-frame` with `picture { display: block; width: 100%; height: 100%; }` so the inner `img` keeps the contain rule.
