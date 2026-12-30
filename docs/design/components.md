# Karaft Art — Design tokens and components

Source of truth: `design/source/Karaft Art - Design Handoff.pdf` (cited below as "PDF p.N") and `design/source/karaft_art_claude_code_handoff.md` (cited as "handoff md §N"). Rendered PDF pages for side-by-side checks: `design/screenshots/source/pdf-p-NN.png`.

PDF page map: p.1 index · p.2 design tokens · p.3/p.4 Home 1440/390 · p.5/p.6 Collection (Mugs) 1440/390 · p.7/p.8 Product detail 1440/390 · p.9/p.10 Studio & Care 1440/390 · p.11 component states · p.12 Astro handoff notes.

Implementation: native CSS custom properties in `src/styles/tokens.css` (plan Phase 2). Concept photos and sample listing data in the PDF are placeholders only.

## 1. Tokens (PDF p.2, handoff md §2)

### Color
| Token | Value | Name | Use |
|---|---|---|---|
| `--color-bg` | `#FAF8F5` | Warm Alabaster | Page background |
| `--color-surface` | `#F2EDE4` | Soft Clay | Bands: "Fresh from the kiln", buying guide, care strip, footer |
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
- Media: 4:3 everywhere (photos and video), natural colour, no product crop.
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
- Desktop: logo left (original Etsy storefront `kARafT` mark, link `aria-label="Karaft Art home"`), centered links `Mugs · Cups · Plates · Studio & Care`, right `Visit Etsy Shop ↗`. Bottom rule `--color-border`.
- Active page link: Kiln Rust text with a short rust underline (PDF p.5/p.7). Use `aria-current="page"`.
- Mobile (390): logo + menu toggle. Open panel (PDF p.11): logo stays visible, close `×` button, serif rows `Mugs, Cups, Plates, Studio & Care` each 56px tall with right `→` and 1px border separators, then `Visit Etsy Shop ↗` in rust. Closing returns focus to the toggle. Toggle has `aria-expanded` and `aria-controls`. Native `<details>`-based panel is acceptable (PDF p.12).

### Footer (PDF p.3, p.7)
- `--color-surface` background. Three columns: logo + "Handmade stoneware from Izmir, Turkey." · `EXPLORE` (Mugs, Cups, Plates, Studio & Care) · `FIND THE STUDIO` (`Instagram ↗`, `Etsy Shop ↗`). Column labels are rust uppercase eyebrows.
- Bottom line `Karaft Art · Izmir, Turkey` in muted text, plus Etsy's required trademark notice in small muted text (plan Phase 3).
- Mobile: columns stack.

### Breadcrumb
- Muted sans label size, `/` separators: `Home / Mugs / Speckled Latte Mug`. Last item is current page (`aria-current="page"`, not a link). `<nav aria-label="Breadcrumb">`.

### Product card (PDF p.3, p.5, p.11)
- Whole card is one link to `/pieces/[slug]/`. 4:3 image (radius 0), serif card title, muted `350 ml · Oat Speckle` line, then price (sans, demi bold) + availability text.
- Availability on cards is plain text, not a pill: `In Stock` / `Made to Order` in muted; `Sold Out` in Kiln Rust.
- States: **default** · **hover** (pointer only): image swaps to the second photo (rim/detail), title turns Kiln Rust with a trailing `→` · **focus**: ring around the card link · **sold out**: same layout, `Sold Out` in rust, card stays linked.

### Collection card (Home "Shop by collection", PDF p.3)
- 4:3 image on `--color-bg`, title at bottom with `→`. Hover: title rust. Three across desktop; stacks on mobile.

### Availability pill (product detail, PDF p.7)
- `• In Stock on Etsy`, Olive text on Pale Olive, small label size, radius 2px. Made-to-order uses the same pill with its own label. Sold out uses no pill: `Sold Out` text in Kiln Rust (PDF p.11).

### Media gallery (PDF p.7, p.8, p.12)
- 4:3 primary frame + 5 thumbnail buttons in a row: front, rim, base, lifestyle, video (video thumb shows a play icon).
- Selected thumbnail: visible border/outline (thin charcoal) so it is not conveyed only by image. Thumbs are buttons with descriptive `aria-label`, min 44px hit area.
- Video: native `<video controls preload="none">`, loaded only when selected. Every asset reachable without JS.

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
- 3 product cards in a row on desktop; on 390 a native `overflow-x: auto` horizontal scroll row, plus `Browse all [category] →` link. No carousel JS.

## 3. Designer decisions (not explicit in the PDF)
Small gaps filled so implementation is unambiguous. Change only via decision log.
1. Made-to-order on the detail page uses the same olive pill with the label `• Made to Order on Etsy`; the CTA stays `Buy on Etsy ↗`.
2. Selected gallery thumbnail: 1px charcoal border plus `aria-pressed="true"` (PDF shows a framed thumb; exact weight not specified).
3. No box shadows and no disabled button state anywhere.
4. Card hover uses a color transition ≤150ms; image swap is instant. Both disabled under `prefers-reduced-motion`.
