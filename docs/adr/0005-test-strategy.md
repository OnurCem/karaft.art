# ADR 0005: Test strategy

- Status: Accepted
- Date: 2026-12-30

## Context
T-000 set up `astro check`, Vitest and a CI workflow (type-check, unit tests, build) on every pull request. Each later task needs one testable acceptance criterion that CI or a reviewer can verify.

## Decision
- **Unit tests (Vitest, existing):** schemas, loader merge, availability mapping, ordering, sync validation and report logic, script behaviour against mocked Etsy responses. No live network in tests.
- **Built-output tests (Vitest over `dist/`):** after `npm run build`, tests parse the generated HTML (with `node-html-parser`, added by the first task that needs it) to check routes, headings, meta tags, links and JSON-LD. CI runs them after the build step via `npm run test:dist`.
- **Browser tests (Playwright, Chromium only):** introduced by the first task that needs real interaction (T-010, mobile menu). Used for keyboard navigation, JavaScript-disabled behaviour and 390 px / 1440 px layout checks against `astro preview`. CI installs only Chromium.
- **Lighthouse CI (mobile preset):** T-024 runs three audits each for `/`, `/mugs/` and `/pieces/speckled-latte-mug/` against the local fixture build. Median Performance, Accessibility, Best Practices and SEO must be at least 0.95, and median CLS must be 0. Reports stay in workflow artifacts; Lighthouse must not request `etsy.com` or `etsystatic.com`.
- **Visual conformance:** the Designer compares screenshots at 1440 px and 390 px with the PDF boards; UI PRs attach both screenshots.
- No lint tool beyond `astro check` and TypeScript strict unless a recurring quality issue justifies one.

## Consequences
- Each UI task's acceptance criterion names the automated check plus the PDF page for the design review.
