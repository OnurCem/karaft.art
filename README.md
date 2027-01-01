# Karaft Art

Karaft Art is a static website for handmade ceramics, built with Astro. The site presents the studio and catalog; every buy action sends the visitor to the matching Etsy listing. There is no on-site cart or checkout.

## Prerequisites

- Node.js 24.24.0 (see `.nvmrc`)
- npm

## Commands

```sh
npm install
npm run dev
npm run build
npm run build:preview
npm run preview
npm run check
npm test
npm run test:dist
npm run test:e2e
npm run new-piece -- <listingId>
npm run generate:brand
```

- `npm install` installs dependencies.
- `npm run dev` starts the local development server and keeps the internal review pages (`/_sandbox/`, `/_styleguide/`, `/_pieces/`) for design review.
- `npm run build` builds the site to `dist/`. Draft legal pages are allowed, with a visible pending-approval notice. Temporary review pages are included and carry `noindex`.
- `npm run build:preview` builds the public sample-data preview for GitHub Pages at `https://onurcem.github.io/karaft.art/`. It sets `KARAFT_PREVIEW=true`, uses the committed fixture snapshot only, shows a "Preview: sample data" banner, disables every Etsy link, emits `noindex, nofollow`, and writes a crawlable `robots.txt` with no sitemap. The production build does not use this mode.
- `npm run build:production` is the launch build. It fails if legal copy is empty, missing a last-updated date, still `approval: pending`, or still contains `[CONTACT EMAIL PENDING]`. It also fails, naming the piece, if an overlay sets `careVerified: true` or a food-safe, lead-free, microwave-safe or dishwasher-safe flag without `careConfirmedBy: owner` and `careConfirmedAt` as an ISO date. Production builds never use the fixture snapshot: the catalog must be a live snapshot or an explicit non-fixture `ETSY_SNAPSHOT` path, and a missing snapshot fails the build. Production mode is `KARAFT_PRODUCTION=true` or `1`, or `PROD=true` or `1`. In that mode the internal review pages are not registered, so they are never evaluated or written to `dist/` and cannot appear in the sitemap. That keeps a launch build working when the catalog is empty or every piece is private or retired. Fixture overlays and `npm run build` may omit the confirmation fields.
- `npm run preview` serves the last build locally. After `npm run build` the internal review pages are present; after `npm run build:production` they are not.
- `npm run check` runs Astro and TypeScript diagnostics.
- `npm test` runs unit tests.
- `npm run test:dist` runs built-output tests against `dist/` after `npm run build`.
- `npm run test:e2e` builds the site, then runs Playwright Chromium tests against `astro preview`. Install the browser once with `npx playwright install chromium`.
- `npm run new-piece -- <listingId>` scaffolds `src/content/pieces/<slug>.md` from the local Etsy snapshot. It never calls the Etsy API, never overwrites an existing overlay, and leaves `careVerified: false`. Set `mature` by hand when needed. Set `careConfirmedBy: owner` and `careConfirmedAt` only after the owner confirms that piece's care claims.
- `npm run generate:brand` copies the production logo, favicon, manifest, and default Open Graph assets from `brand/` into `public/`, and writes `robots.txt`. See `brand/README.md`.

Copy `.env.example` to `.env` when you need Etsy API credentials. Keep real values out of git.

`npm run sync:etsy` fetches the shop catalog through the public Etsy API and writes a build-local snapshot under `data/etsy/` plus media under `data/media/`. Pass `--dry-run` to report without writing, recovering, or deleting files. If a swap journal is unreadable, the sync stops with a clear error; run `npm run sync:etsy -- --recover` to inspect backups and staging and restore the previous catalog. `--bootstrap` allows a first run when no snapshot exists but other catalog signs are present. `ETSY_SYNC_REQUEST_BUDGET` caps API, retry, media and redirect requests for one run (default 500). Tests mock every HTTP response and never call the live API.
