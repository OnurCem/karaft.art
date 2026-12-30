import { describe, expect, it } from 'vitest';
import {
  findHtmlCeramicsWordingHits,
  findManifestCeramicsWordingHits,
  isPerPieceJsonLd,
  type CeramicsWordingHit,
} from './ceramics-wording';

function surfaces(hits: readonly CeramicsWordingHit[]): string[] {
  return hits.map((hit) => hit.surface);
}

function pageShell(body: string, extras = ''): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <title>Home · Karaft Art</title>
    <meta name="description" content="Small-batch ceramic mugs, cups, and plates." />
    <meta property="og:title" content="Home · Karaft Art" />
    <meta property="og:description" content="Small-batch ceramic mugs, cups, and plates." />
    <meta property="og:image" content="https://karaft.art/og-default.png" />
    <meta property="og:image:alt" content="Karaft Art — handmade ceramics from Izmir, Turkey" />
    <meta property="og:site_name" content="Karaft Art" />
    <meta name="twitter:title" content="Home · Karaft Art" />
    <meta name="twitter:description" content="Small-batch ceramic mugs, cups, and plates." />
    <meta name="twitter:image:alt" content="Karaft Art — handmade ceramics from Izmir, Turkey" />
    ${extras}
  </head>
  <body>
    <a class="skip-link" href="#main">Skip to main content</a>
    <header>
      <a href="/" aria-label="Karaft Art home">Karaft Art</a>
    </header>
    <main>${body}</main>
    <footer>
      <p>Handmade ceramics from Izmir, Turkey.</p>
    </footer>
  </body>
</html>`;
}

function productPageHtml(options: {
  heading?: string;
  story?: string;
  spec?: string;
  galleryAlt?: string;
  pairsHeading?: string;
  footer?: string;
  headerLabel?: string;
  jsonLd?: string;
  ogAlt?: string;
  ogImage?: string;
}): string {
  const heading = options.heading ?? 'Oat Stoneware Saucer';
  const story = options.story ?? 'A small oat-satin saucer.';
  const spec = options.spec ?? 'Stoneware';
  const galleryAlt = options.galleryAlt ?? 'Oat Stoneware Saucer, front';
  const pairsHeading = options.pairsHeading ?? 'Pairs well with';
  const footer = options.footer ?? 'Handmade ceramics from Izmir, Turkey.';
  const headerLabel = options.headerLabel ?? 'Karaft Art home';
  const jsonLd =
    options.jsonLd ??
    JSON.stringify({
      '@type': 'Product',
      name: 'Oat Stoneware Saucer',
      description: 'Synthetic fixture listing for Oat Stoneware Saucer.',
      url: 'https://karaft.art/pieces/oat-stoneware-saucer/',
    });
  const ogAlt = options.ogAlt ?? 'Oat Stoneware Saucer, front';
  const ogImage =
    options.ogImage ?? 'https://karaft.art/pieces/oat-stoneware-saucer.png';

  return `<!doctype html>
<html lang="en">
  <head>
    <title>${heading} · Karaft Art</title>
    <meta name="description" content="${story}" />
    <meta property="og:title" content="${heading} · Karaft Art" />
    <meta property="og:description" content="${story}" />
    <meta property="og:image" content="${ogImage}" />
    <meta property="og:image:alt" content="${ogAlt}" />
    <meta property="og:site_name" content="Karaft Art" />
    <meta name="twitter:title" content="${heading} · Karaft Art" />
    <meta name="twitter:description" content="${story}" />
    <meta name="twitter:image:alt" content="${ogAlt}" />
    <script type="application/ld+json">${jsonLd}</script>
  </head>
  <body>
    <a class="skip-link" href="#main">Skip to main content</a>
    <header>
      <a href="/" aria-label="${headerLabel}">Karaft Art</a>
    </header>
    <main>
      <article class="product-page" data-product-page data-piece-slug="oat-stoneware-saucer">
        <nav class="breadcrumb" aria-label="Breadcrumb">
          <ol>
            <li><a href="/">Home</a></li>
            <li><a href="/plates/">Plates</a></li>
            <li><span aria-current="page">${heading}</span></li>
          </ol>
        </nav>
        <div data-media-gallery>
          <img alt="${galleryAlt}" />
          <video aria-label="Silent studio video of ${heading}."></video>
        </div>
        <h1>${heading}</h1>
        <p data-product-subtitle>Oat Satin · 14 cm</p>
        <p data-product-tagline>${story}</p>
        <section class="product-page__story">
          <h2>Story & feel</h2>
          <div class="product-page__story-body"><p>${story}</p></div>
        </section>
        <section class="product-page__specs">
          <h2>Specifications</h2>
          <table class="product-page__table">
            <tbody>
              <tr><th>Clay & firing</th><td>${spec}</td></tr>
            </tbody>
          </table>
        </section>
        <section data-pairs-with>
          <h2>${pairsHeading}</h2>
          <article data-product-card data-piece-slug="oat-stoneware-saucer">
            <h3>${heading}</h3>
          </article>
        </section>
      </article>
    </main>
    <footer>
      <p>${footer}</p>
    </footer>
  </body>
</html>`;
}

describe('ceramics wording checker', () => {
  it('returns no hits for clean site-level copy', () => {
    const hits = findHtmlCeramicsWordingHits(
      pageShell('<h1>Wheel-thrown ceramics for everyday rituals.</h1>'),
      'index.html',
    );
    expect(hits).toEqual([]);
  });

  it('catches stoneware on the Studio & Care page', () => {
    const hits = findHtmlCeramicsWordingHits(
      pageShell('<h1>Studio & care</h1><h2>Caring for stoneware</h2>'),
      'studio-and-care/index.html',
    );
    expect(hits.length).toBeGreaterThan(0);
    expect(surfaces(hits)).toContain('studio-page');
  });

  it('catches stoneware in WebSite JSON-LD', () => {
    const hits = findHtmlCeramicsWordingHits(
      pageShell(
        '<h1>Home</h1>',
        `<script type="application/ld+json">${JSON.stringify({
          '@type': 'WebSite',
          name: 'Karaft Art',
          description: 'Handmade stoneware from Izmir, Turkey.',
        })}</script>`,
      ),
      'index.html',
    );
    expect(surfaces(hits)).toContain('json-ld');
  });

  it('catches stoneware in Organization JSON-LD', () => {
    const hits = findHtmlCeramicsWordingHits(
      pageShell(
        '<h1>Home</h1>',
        `<script type="application/ld+json">${JSON.stringify({
          '@type': 'Organization',
          name: 'Karaft Art stoneware studio',
        })}</script>`,
      ),
      'index.html',
    );
    expect(surfaces(hits)).toContain('json-ld');
  });

  it('catches stoneware in FAQPage JSON-LD', () => {
    const hits = findHtmlCeramicsWordingHits(
      pageShell(
        '<h1>Handmade ceramic mugs</h1>',
        `<script type="application/ld+json">${JSON.stringify({
          '@type': 'FAQPage',
          mainEntity: [
            {
              '@type': 'Question',
              name: 'Is this stoneware?',
              acceptedAnswer: { '@type': 'Answer', text: 'Yes.' },
            },
          ],
        })}</script>`,
      ),
      'mugs/index.html',
    );
    expect(surfaces(hits)).toContain('json-ld');
  });

  it('catches stoneware in img alt on site chrome and sections', () => {
    const hits = findHtmlCeramicsWordingHits(
      pageShell(
        '<section><img alt="Handmade stoneware from Izmir, Turkey" /></section>',
      ),
      'index.html',
    );
    expect(surfaces(hits)).toContain('img-alt');
  });

  it('catches stoneware in aria-label on site chrome and sections', () => {
    const hits = findHtmlCeramicsWordingHits(
      pageShell(
        '<section aria-label="Stoneware care"><h2>Care</h2></section>',
      ),
      'studio-and-care/index.html',
    );
    expect(surfaces(hits)).toContain('aria-label');
  });

  it('catches stoneware in home, collection, 404, and legal page sections', () => {
    const pages = [
      ['index.html', '<h1>Wheel-thrown stoneware for everyday rituals.</h1>'],
      ['mugs/index.html', '<h1>Handmade stoneware mugs</h1>'],
      ['404.html', '<h1>This stoneware piece is missing</h1>'],
      ['terms/index.html', '<h1>Terms</h1><p>These terms cover stoneware sales.</p>'],
    ] as const;

    for (const [relativePath, body] of pages) {
      const hits = findHtmlCeramicsWordingHits(pageShell(body), relativePath);
      expect(hits.length, relativePath).toBeGreaterThan(0);
      expect(surfaces(hits), relativePath).toContain('page-section');
    }
  });

  it('catches stoneware in the web manifest name and description', () => {
    const nameHits = findManifestCeramicsWordingHits(
      JSON.stringify({
        name: 'Karaft Art stoneware',
        description: 'Handmade ceramics from Karaft Art in Izmir, Turkey.',
      }),
    );
    expect(surfaces(nameHits)).toContain('manifest-name');

    const descriptionHits = findManifestCeramicsWordingHits(
      JSON.stringify({
        name: 'Karaft Art',
        description: 'Handmade stoneware from Karaft Art in Izmir, Turkey.',
      }),
    );
    expect(surfaces(descriptionHits)).toContain('manifest-description');
  });

  it('exempts per-piece card, gallery, story, specs, and Product JSON-LD without skipping the product page', () => {
    const cleanHits = findHtmlCeramicsWordingHits(
      productPageHtml({}),
      'pieces/oat-stoneware-saucer/index.html',
    );
    expect(cleanHits).toEqual([]);
    expect(
      isPerPieceJsonLd(
        JSON.stringify({
          '@type': 'Product',
          name: 'Oat Stoneware Saucer',
        }),
      ),
    ).toBe(true);
    expect(
      isPerPieceJsonLd(
        JSON.stringify({
          '@type': 'WebSite',
          description: 'Handmade stoneware',
        }),
      ),
    ).toBe(false);

    const footerHits = findHtmlCeramicsWordingHits(
      productPageHtml({ footer: 'Handmade stoneware from Izmir, Turkey.' }),
      'pieces/oat-stoneware-saucer/index.html',
    );
    expect(footerHits.length).toBeGreaterThan(0);
    expect(surfaces(footerHits)).toContain('chrome');

    const sectionHits = findHtmlCeramicsWordingHits(
      productPageHtml({ pairsHeading: 'Pairs well with stoneware' }),
      'pieces/oat-stoneware-saucer/index.html',
    );
    expect(sectionHits.length).toBeGreaterThan(0);
    expect(surfaces(sectionHits)).toContain('page-section');

    const headerHits = findHtmlCeramicsWordingHits(
      productPageHtml({ headerLabel: 'Karaft Art stoneware home' }),
      'pieces/oat-stoneware-saucer/index.html',
    );
    expect(headerHits.length).toBeGreaterThan(0);
    expect(surfaces(headerHits)).toContain('aria-label');
  });

  it('still scans default Open Graph alt text on a product page', () => {
    const hits = findHtmlCeramicsWordingHits(
      productPageHtml({
        heading: 'Synthetic mature cup',
        story: 'A quiet cup.',
        spec: 'Earthenware',
        galleryAlt: 'Synthetic mature cup, front',
        ogImage: 'https://karaft.art/og-default.png',
        ogAlt: 'Karaft Art — handmade stoneware from Izmir, Turkey',
        jsonLd: JSON.stringify({
          '@type': 'Product',
          name: 'Synthetic mature cup',
        }),
      }),
      'pieces/synthetic-mature-cup/index.html',
    );
    expect(surfaces(hits)).toContain('metadata');
  });
});
