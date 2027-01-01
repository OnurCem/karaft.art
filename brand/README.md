# Karaft Art brand assets

Production sources for the charcoal `kARafT` logo, approved by Onur on 2027-01-01.

- `karaft-logo-charcoal.svg` — full logo for the header, mobile header, and footer. Fill is `currentColor`; the site sets `color: var(--color-text)` (`#1F1D1A`). A copy lives in `src/assets/brand/` so Astro can inline it.
- `karaft-logo-white.svg` — white reverse, for dark surfaces only. The current site has no dark surfaces. A copy lives in `src/assets/brand/`.
- `karaft-mark-charcoal.svg` — standard two-sprig mark, 180px and above.
- `karaft-mark-small-charcoal.svg` — heavy two-sprig mark, 48px and below.
- `favicon.svg`, `favicon-16.png`, `favicon-32.png`, `favicon-48.png`, `favicon.ico` — favicon set on an Alabaster `#FAF8F5` tile.
- `apple-touch-icon-180.png` — Apple touch icon.
- `icon-192.png`, `icon-512.png` — web manifest icons.
- `og-default.png` — default 1200×630 Open Graph image with the full logo and “Handmade ceramics from Izmir, Turkey.”

These files use only Karaft Art branding. Do not add an Etsy logo, Etsy orange, or an Etsy-like look (C-10).

Publish the committed `public/` icons, manifest, and default Open Graph PNG with:

```sh
npm run generate:brand
```

The publisher copies the production files above. The default OG image is the Designer-supplied PNG because the project fonts Baskerville and Avenir Next are not available to the previous SVG rasterizer.
