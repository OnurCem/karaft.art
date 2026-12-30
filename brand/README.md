# Interim Karaft Art brand assets

There is no final logo file yet. These SVG sources are an **interim** typographic mark:

- `favicon.svg` — a charcoal `K` (`#1F1D1A`) on Warm Alabaster (`#FAF8F5`), square corners.
- `og-default.svg` — the `Karaft Art` wordmark, the studio tagline, and `karaft.art` on the same Alabaster field.

They use only Karaft Art branding. Do not add an Etsy logo, Etsy orange, or an Etsy-like look (C-10).

Regenerate the committed `public/` icons, manifest, and default Open Graph PNG with:

```sh
npm run generate:brand
```

The generator rasterizes the SVG sources with Sharp. The Open Graph wordmark expects a serif such as Liberation Serif (present on typical Linux CI images) or another installed serif fallback.

When Onur supplies the final `kARafT` mark, replace the SVG sources, rerun the generator, and commit the new `public/` outputs.
