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
npm run preview
npm run check
npm test
npm run test:dist
npm run test:e2e
```

- `npm install` installs dependencies.
- `npm run dev` starts the local development server.
- `npm run build` builds the production site to `dist/`.
- `npm run preview` serves the production build locally.
- `npm run check` runs Astro and TypeScript diagnostics.
- `npm test` runs unit tests.
- `npm run test:dist` runs built-output tests against `dist/` after `npm run build`.
- `npm run test:e2e` runs Playwright Chromium tests against `astro preview` after `npm run build`. Install the browser once with `npx playwright install chromium`.

Copy `.env.example` to `.env` when you need Etsy API credentials. Keep real values out of git.

`npm run sync:etsy` fetches the shop catalog through the public Etsy API and writes a build-local snapshot under `data/etsy/` plus media under `data/media/`. Pass `--dry-run` to report without writing. Tests mock every HTTP response and never call the live API.
