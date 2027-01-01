import { describe, expect, it } from 'vitest';
import { APPROVED_CONTACT_EMAIL, ETSY_TRADEMARK_NOTICE } from '../site';
import {
  formatComplianceIssues,
  isAllowedEtsyHref,
  isAllowedMailtoHref,
  isHostingRedirectScanPath,
  scanHtmlForEtsyCompliance,
  scanRedirectConfig,
} from './link-compliance';

const NOTICE =
  "The term 'Etsy' is a trademark of Etsy, Inc. This Application uses Etsy's API, but is not endorsed or certified by Etsy.";
const SHOP = 'https://karaftart.etsy.com';
const LISTING =
  'https://karaftart.etsy.com/listing/9000000001/speckled-latte-mug';
/** Reserved .invalid address that can never become the approved contact. */
const NEVER_APPROVED_MAILTO = 'mailto:scanner-negative@karaft.invalid';

const COMPLIANT_CSS = `
:root { --color-text: #1F1D1A; --color-surface: #F2EDE4; }
.site-footer { background-color: var(--color-surface); }
.site-footer__notice { color: var(--color-text); font-size: 16px; }
`;

function compliantPage(body = ''): string {
  return `<!doctype html>
<html>
  <head><title>Karaft Art</title></head>
  <body>
    ${body}
    <footer class="site-footer">
      <p class="site-footer__notice" data-etsy-trademark-notice>${NOTICE}</p>
      <nav aria-label="Legal">
        <a href="/terms/">Terms</a>
        <a href="/privacy/">Privacy</a>
      </nav>
    </footer>
  </body>
</html>`;
}

function scan(html: string, extras: { css?: string; scripts?: string[] } = {}) {
  return scanHtmlForEtsyCompliance({
    html,
    page: 'fixture.html',
    css: extras.css ?? COMPLIANT_CSS,
    scripts: extras.scripts,
  });
}

function rulesOf(html: string, extras: { css?: string; scripts?: string[] } = {}) {
  return scan(html, extras).map((issue) => issue.rule);
}

describe('Etsy href allow rule', () => {
  it('accepts the shop URL and a listing URL on karaftart.etsy.com', () => {
    expect(isAllowedEtsyHref(SHOP)).toBe(true);
    expect(isAllowedEtsyHref(LISTING)).toBe(true);
  });

  it('rejects query, fragment, userinfo, port, http, and other Etsy hosts', () => {
    expect(isAllowedEtsyHref(`${SHOP}?ref=share`)).toBe(false);
    expect(isAllowedEtsyHref(`${LISTING}#reviews`)).toBe(false);
    expect(isAllowedEtsyHref('https://seller@karaftart.etsy.com')).toBe(false);
    expect(isAllowedEtsyHref('https://karaftart.etsy.com:443')).toBe(false);
    expect(isAllowedEtsyHref('http://karaftart.etsy.com')).toBe(false);
    expect(isAllowedEtsyHref('https://www.etsy.com/shop/KaraftArt')).toBe(false);
  });

  it('rejects a listing URL with a trailing slash after the slug', () => {
    expect(isAllowedEtsyHref(`${LISTING}/`)).toBe(false);
  });

  it('requires the T-027b canonical listing format', () => {
    expect(isAllowedEtsyHref(`${SHOP}/`)).toBe(true);
    expect(
      isAllowedEtsyHref('https://karaftart.etsy.com/listing/9000000001'),
    ).toBe(false);
    expect(
      isAllowedEtsyHref(
        'https://karaftart.etsy.com/listing/9000000001/speckled%2Dlatte%2Dmug',
      ),
    ).toBe(false);
    expect(isAllowedEtsyHref(`${LISTING}/extra`)).toBe(false);
    expect(
      isAllowedEtsyHref(
        'HTTPS://karaftart.etsy.com/listing/9000000001/speckled-latte-mug',
      ),
    ).toBe(false);
    expect(
      isAllowedEtsyHref(
        'https://KARAFTART.ETSY.COM/listing/9000000001/speckled-latte-mug',
      ),
    ).toBe(false);
  });
});

describe('compliant fixture', () => {
  it('passes a page with a plain shop link, listing offer URL, notice, and legal links', () => {
    const html = compliantPage(`
      <a href="${SHOP}">Etsy Shop</a>
      <a href="${LISTING}">Buy on Etsy</a>
      <script type="application/ld+json">${JSON.stringify({
        '@type': 'Product',
        offers: { '@type': 'Offer', url: LISTING },
      })}</script>
      <script type="application/ld+json">${JSON.stringify({
        '@type': 'Organization',
        sameAs: [SHOP],
      })}</script>
    `);

    expect(NOTICE).toBe(ETSY_TRADEMARK_NOTICE);
    expect(formatComplianceIssues(scan(html))).toEqual([]);
  });
});

describe('negative fixtures for each Etsy compliance rule', () => {
  it('fails an Etsy href that is not https on karaftart.etsy.com', () => {
    expect(
      rulesOf(compliantPage('<a href="https://www.etsy.com/shop/KaraftArt">Shop</a>')),
    ).toContain('etsy-href');
    expect(
      rulesOf(compliantPage('<a href="http://karaftart.etsy.com">Shop</a>')),
    ).toContain('etsy-href');
  });

  it('fails a listing href with a trailing slash after the slug', () => {
    expect(
      rulesOf(compliantPage(`<a href="${LISTING}/">Buy</a>`)),
    ).toContain('etsy-href');
    expect(
      rulesOf(
        compliantPage(
          `<script type="application/ld+json">${JSON.stringify({
            '@type': 'Product',
            offers: { '@type': 'Offer', url: `${LISTING}/` },
          })}</script>`,
        ),
      ),
    ).toContain('etsy-href');
  });

  it('fails an Etsy href with a query, fragment, userinfo, or port', () => {
    expect(
      rulesOf(compliantPage(`<a href="${SHOP}?utm_source=site">Shop</a>`)),
    ).toContain('etsy-href');
    expect(
      rulesOf(compliantPage(`<a href="${LISTING}#reviews">Buy</a>`)),
    ).toContain('etsy-href');
    expect(
      rulesOf(
        compliantPage('<a href="https://user@karaftart.etsy.com">Shop</a>'),
      ),
    ).toContain('etsy-href');
    expect(
      rulesOf(
        compliantPage('<a href="https://karaftart.etsy.com:8443">Shop</a>'),
      ),
    ).toContain('etsy-href');
  });

  it('fails when an Etsy URL appears outside a plain anchor href', () => {
    expect(
      rulesOf(compliantPage(`<p>See ${SHOP} for the shop.</p>`)),
    ).toContain('etsy-url-outside-anchor');
    expect(
      rulesOf(compliantPage(`<link rel="prefetch" href="${SHOP}">`)),
    ).toContain('etsy-url-outside-anchor');
    expect(
      rulesOf(compliantPage(`<form action="${SHOP}"></form>`)),
    ).toContain('etsy-url-outside-anchor');
    expect(
      rulesOf(compliantPage(`<map><area href="${SHOP}" alt="shop"></map>`)),
    ).toContain('etsy-url-outside-anchor');
    expect(
      rulesOf(
        compliantPage(
          `<svg><a xlink:href="${SHOP}"><text>shop</text></a></svg>`,
        ),
      ),
    ).toContain('etsy-url-outside-anchor');
    expect(
      rulesOf(compliantPage(`<img src="/mug.jpg" srcset="${SHOP} 1x">`)),
    ).toContain('etsy-url-outside-anchor');
    expect(
      rulesOf(
        compliantPage(`<div style="background: url(${SHOP})"></div>`),
      ),
    ).toContain('etsy-url-outside-anchor');
    expect(
      rulesOf(compliantPage(`<script>const shop = "${SHOP}";</script>`)),
    ).toContain('etsy-url-outside-anchor');
  });

  it('fails a JSON-LD Etsy URL that is not a compliant offer or sameAs url', () => {
    const badSameAs = compliantPage(
      `<script type="application/ld+json">${JSON.stringify({
        '@type': 'Organization',
        sameAs: ['https://www.etsy.com/shop/KaraftArt'],
      })}</script>`,
    );
    expect(rulesOf(badSameAs)).toContain('etsy-url-outside-anchor');

    const badOffer = compliantPage(
      `<script type="application/ld+json">${JSON.stringify({
        '@type': 'Product',
        offers: {
          '@type': 'Offer',
          url: 'https://www.etsy.com/listing/9000000001',
        },
      })}</script>`,
    );
    expect(rulesOf(badOffer)).toContain('etsy-href');

    const offsiteOffer = compliantPage(
      `<script type="application/ld+json">${JSON.stringify({
        '@type': 'Product',
        offers: {
          '@type': 'Offer',
          url: 'https://example.com/offer',
        },
      })}</script>`,
    );
    expect(rulesOf(offsiteOffer)).toContain('etsy-href');
  });

  it('fails a meta refresh', () => {
    expect(
      rulesOf(
        compliantPage(
          `<meta http-equiv="refresh" content="0;url=${SHOP}">`,
        ),
      ),
    ).toContain('meta-refresh');
  });

  it('fails a script that changes location or opens Etsy', () => {
    expect(
      rulesOf(compliantPage('<script>location.href = "/mugs/";</script>')),
    ).toContain('script-location');
    expect(
      rulesOf(compliantPage('<script>location.assign("/mugs/");</script>')),
    ).toContain('script-location');
    expect(
      rulesOf(compliantPage('<script>location.replace("/mugs/");</script>')),
    ).toContain('script-location');
    expect(
      rulesOf(compliantPage(`<script>window.open("${SHOP}");</script>`)),
    ).toContain('script-location');
    expect(
      rulesOf(compliantPage(''), {
        scripts: ['window.location = "https://karaftart.etsy.com";'],
      }),
    ).toContain('script-location');
    expect(
      rulesOf(compliantPage('<button onclick="location.href=\'/mugs/\'">Go</button>')),
    ).toContain('script-location');
    expect(
      rulesOf(
        compliantPage('<button onclick="location.assign(\'/mugs/\')">Go</button>'),
      ),
    ).toContain('script-location');
    expect(
      rulesOf(
        compliantPage('<form onsubmit="location.replace(\'/mugs/\')"></form>'),
      ),
    ).toContain('script-location');
    expect(
      rulesOf(compliantPage('<script>location["href"]="/mugs/";</script>')),
    ).toContain('script-location');
    expect(
      rulesOf(
        compliantPage(
          '<script>const l = window.location; l.href = "/mugs/";</script>',
        ),
      ),
    ).toContain('script-location');
    expect(
      rulesOf(
        compliantPage('<a href="javascript:location.href=\'/mugs/\'">Go</a>'),
      ),
    ).toContain('script-location');
  });

  it('fails known link-shortener hosts', () => {
    expect(
      rulesOf(compliantPage('<a href="https://bit.ly/karaft">Shop</a>')),
    ).toContain('shortener');
    expect(
      rulesOf(compliantPage('<a href="https://t.co/abc">Shop</a>')),
    ).toContain('shortener');
    expect(
      rulesOf(compliantPage('<a href="https://tinyurl.com/abc">Shop</a>')),
    ).toContain('shortener');
    expect(
      rulesOf(compliantPage('<a href="https://etsy.me/abc">Shop</a>')),
    ).toContain('shortener');
    expect(
      rulesOf(compliantPage('<a href="https://short.io/abc">Shop</a>')),
    ).toContain('shortener');
    expect(
      rulesOf(compliantPage('<a href="https://dub.sh/abc">Shop</a>')),
    ).toContain('shortener');
  });

  it('fails a QR code image that links off-site', () => {
    expect(
      rulesOf(
        compliantPage(
          `<a href="${SHOP}"><img src="/qr-shop.png" alt="QR code for the shop"></a>`,
        ),
      ),
    ).toContain('qr-code');
  });

  it('fails a missing or altered footer notice and missing legal links', () => {
    const missingNotice = `<!doctype html><html><body>
      <footer class="site-footer">
        <nav aria-label="Legal">
          <a href="/terms/">Terms</a>
          <a href="/privacy/">Privacy</a>
        </nav>
      </footer>
    </body></html>`;
    expect(rulesOf(missingNotice)).toContain('footer-notice');

    const wrongNotice = compliantPage().replace(NOTICE, 'Etsy is a trademark.');
    expect(rulesOf(wrongNotice)).toContain('footer-notice');

    const missingLegal = compliantPage().replace('href="/privacy/"', 'href="/about/"');
    expect(rulesOf(missingLegal)).toContain('footer-legal');

    expect(
      rulesOf(compliantPage(), { css: 'body { color: black; }' }),
    ).toContain('footer-notice');
  });

  it('fails a 12px notice even when body text is 16px', () => {
    expect(
      rulesOf(compliantPage(), {
        css: `
          :root { --color-text: #1F1D1A; --color-surface: #F2EDE4; }
          body { font-size: 16px; }
          .site-footer { background-color: var(--color-surface); }
          .site-footer__notice { color: var(--color-text); font-size: 12px; }
        `,
      }),
    ).toContain('footer-notice');
  });

  it('fails a footer wrapped in a hidden ancestor', () => {
    const html = compliantPage().replace(
      '<footer class="site-footer">',
      '<div hidden><footer class="site-footer">',
    ).replace('</footer>', '</footer></div>');
    expect(rulesOf(html)).toContain('footer-notice');
  });

  it('fails an inline notice override of 6px at opacity 0.05', () => {
    const html = compliantPage().replace(
      'data-etsy-trademark-notice>',
      'data-etsy-trademark-notice style="font-size:6px;opacity:0.05">',
    );
    expect(rulesOf(html)).toContain('footer-notice');
  });

  it('fails mailto links that are not the approved plain address', () => {
    expect(NEVER_APPROVED_MAILTO.endsWith('.invalid')).toBe(true);
    expect(APPROVED_CONTACT_EMAIL).not.toBe('scanner-negative@karaft.invalid');
    expect(
      rulesOf(compliantPage(`<a href="${NEVER_APPROVED_MAILTO}">Email</a>`)),
    ).toContain('mailto');
    expect(isAllowedMailtoHref(NEVER_APPROVED_MAILTO)).toBe(false);
    if (APPROVED_CONTACT_EMAIL.trim().length > 0) {
      expect(isAllowedMailtoHref(`mailto:${APPROVED_CONTACT_EMAIL}`)).toBe(true);
      expect(
        rulesOf(
          compliantPage(`<a href="mailto:${APPROVED_CONTACT_EMAIL}">Email</a>`),
        ),
      ).not.toContain('mailto');
    }
    expect(
      isAllowedMailtoHref(`${NEVER_APPROVED_MAILTO}?subject=hello`),
    ).toBe(false);
    if (APPROVED_CONTACT_EMAIL.trim().length > 0) {
      expect(
        isAllowedMailtoHref(`mailto:${APPROVED_CONTACT_EMAIL}?subject=hello`),
      ).toBe(false);
    }
  });

  it('fails ping attributes and off-site form posts', () => {
    expect(
      rulesOf(compliantPage(`<a href="/mugs/" ping="https://karaft.art/track">Mugs</a>`)),
    ).toContain('ping');
    expect(
      rulesOf(compliantPage('<form action="https://example.com/collect"></form>')),
    ).toContain('form-action');
    expect(
      rulesOf(
        compliantPage('<button formaction="https://example.com/collect">Send</button>'),
      ),
    ).toContain('form-action');
  });
});

describe('hosting redirect configs', () => {
  it('allows an internal redirect', () => {
    expect(
      scanRedirectConfig({
        filename: '_redirects',
        contents: '/old-mug  /mugs/  301\n',
      }),
    ).toEqual([]);
  });

  it('fails a redirect to Etsy or any external host', () => {
    expect(
      scanRedirectConfig({
        filename: '_redirects',
        contents: '/shop  https://karaftart.etsy.com  302\n',
      }).map((issue) => issue.rule),
    ).toContain('hosting-redirect');

    expect(
      scanRedirectConfig({
        filename: 'vercel.json',
        contents: JSON.stringify({
          redirects: [{ source: '/shop', destination: 'https://example.com' }],
        }),
      }).map((issue) => issue.rule),
    ).toContain('hosting-redirect');

    expect(
      scanRedirectConfig({
        filename: 'wrangler.toml',
        contents: '[[redirects]]\nto = "https://karaftart.etsy.com"\n',
      }).map((issue) => issue.rule),
    ).toContain('hosting-redirect');

    expect(
      scanRedirectConfig({
        filename: 'astro.config.mjs',
        contents: 'export default { redirects: { "/shop": "https://karaftart.etsy.com" } };',
      }).map((issue) => issue.rule),
    ).toContain('hosting-redirect');

    expect(
      scanRedirectConfig({
        filename: '_headers',
        contents: '/shop\n  Location: https://example.com\n',
      }).map((issue) => issue.rule),
    ).toContain('hosting-redirect');
  });
});

describe('T-026b scanner hardening fixtures', () => {
  it('fails compound and descendant selectors that override the notice', () => {
    expect(
      rulesOf(compliantPage(), {
        css: `
          ${COMPLIANT_CSS}
          .site-footer__notice.x { font-size: 12px; }
        `,
      }),
    ).toContain('footer-notice');
    expect(
      rulesOf(compliantPage(), {
        css: `
          ${COMPLIANT_CSS}
          footer p.site-footer__notice { font-size: 12px; }
        `,
      }),
    ).toContain('footer-notice');
    expect(
      rulesOf(compliantPage(), {
        css: `
          ${COMPLIANT_CSS}
          .site-footer .site-footer__notice { color: var(--color-muted); }
        `,
      }),
    ).toContain('footer-notice');
  });

  it('fails a notice hidden by an inert ancestor or a closed details ancestor', () => {
    const inertHtml = compliantPage().replace(
      '<footer class="site-footer">',
      '<div inert><footer class="site-footer">',
    ).replace('</footer>', '</footer></div>');
    expect(rulesOf(inertHtml)).toContain('footer-notice');

    const closedDetailsHtml = compliantPage().replace(
      '<footer class="site-footer">',
      '<details><summary>Legal</summary><footer class="site-footer">',
    ).replace('</footer>', '</footer></details>');
    expect(rulesOf(closedDetailsHtml)).toContain('footer-notice');
  });

  it('fails Organization sameAs entries that are not the Etsy shop or allowlisted', () => {
    expect(
      rulesOf(
        compliantPage(
          `<script type="application/ld+json">${JSON.stringify({
            '@type': 'Organization',
            sameAs: [SHOP, 'https://www.instagram.com/karaftart/'],
          })}</script>`,
        ),
      ),
    ).toContain('json-ld');
    expect(
      rulesOf(
        compliantPage(
          `<script type="application/ld+json">${JSON.stringify({
            '@type': 'Organization',
            sameAs: ['https://www.etsy.com/shop/KaraftArt'],
          })}</script>`,
        ),
      ).some((rule) => rule === 'etsy-href' || rule === 'etsy-url-outside-anchor' || rule === 'json-ld'),
    ).toBe(true);
    expect(
      rulesOf(
        compliantPage(
          `<script type="application/ld+json">${JSON.stringify({
            '@type': 'Organization',
            sameAs: [LISTING],
          })}</script>`,
        ),
      ),
    ).toContain('json-ld');
    expect(
      rulesOf(
        compliantPage(
          `<script type="application/ld+json">${JSON.stringify({
            '@type': 'OnlineStore',
            sameAs: ['https://www.instagram.com/karaftart/'],
          })}</script>`,
        ),
      ),
    ).toContain('json-ld');
    expect(
      rulesOf(
        compliantPage(
          `<script type="application/ld+json">${JSON.stringify({
            '@type': ['LocalBusiness', 'Store'],
            sameAs: ['https://example.com'],
          })}</script>`,
        ),
      ),
    ).toContain('json-ld');
  });

  it('fails AggregateOffer and other offer-like urls that break the Etsy rule', () => {
    expect(
      rulesOf(
        compliantPage(
          `<script type="application/ld+json">${JSON.stringify({
            '@type': 'Product',
            offers: {
              '@type': 'AggregateOffer',
              url: 'https://www.etsy.com/listing/9000000001',
              lowPrice: 10,
              highPrice: 20,
              priceCurrency: 'USD',
            },
          })}</script>`,
        ),
      ),
    ).toContain('etsy-href');
    expect(
      rulesOf(
        compliantPage(
          `<script type="application/ld+json">${JSON.stringify({
            '@type': 'Product',
            offers: {
              '@type': 'AggregateOffer',
              url: 'https://example.com/offer',
            },
          })}</script>`,
        ),
      ),
    ).toContain('etsy-href');
    expect(
      rulesOf(
        compliantPage(
          `<script type="application/ld+json">${JSON.stringify({
            '@type': 'Product',
            offers: { url: 'https://example.com/offer' },
          })}</script>`,
        ),
      ),
    ).toContain('etsy-href');
  });

  it('fails off-site form actions that use backslashes', () => {
    expect(
      rulesOf(compliantPage('<form action="\\\\example.com\\collect"></form>')),
    ).toContain('form-action');
    expect(
      rulesOf(
        compliantPage(
          '<button formaction="\\\\evil.example\\collect">Send</button>',
        ),
      ),
    ).toContain('form-action');
    expect(
      rulesOf(
        compliantPage('<form action="https:\\\\example.com\\collect"></form>'),
      ),
    ).toContain('form-action');
    expect(
      rulesOf(compliantPage('<form action="/\t/example.com"></form>')),
    ).toContain('form-action');
    expect(
      rulesOf(
        compliantPage('<button formaction="/\t/example.com">Send</button>'),
      ),
    ).toContain('form-action');
  });

  it('fails javascript: URLs after stripping control characters and leading whitespace', () => {
    expect(
      rulesOf(
        compliantPage('<a href=" javascript:location.href=\'/mugs/\'">Go</a>'),
      ),
    ).toContain('script-location');
    expect(
      rulesOf(
        compliantPage('<a href="java\tscript:location.href=\'/mugs/\'">Go</a>'),
      ),
    ).toContain('script-location');
    expect(
      rulesOf(
        compliantPage('<a href="java\nscript:alert(1)">Go</a>'),
      ),
    ).toContain('script-location');
    expect(
      rulesOf(
        compliantPage('<a href="\u0000javascript:alert(1)">Go</a>'),
      ),
    ).toContain('script-location');
  });

  it('fails worker Location or Refresh headers and _headers Refresh', () => {
    expect(
      scanRedirectConfig({
        filename: '_worker.js',
        contents:
          'export default { fetch() { return new Response(null, { headers: { Location: "https://karaftart.etsy.com" } }); } }',
      }).map((issue) => issue.rule),
    ).toContain('hosting-redirect');
    expect(
      scanRedirectConfig({
        filename: 'worker.ts',
        contents:
          'const headers = new Headers();\nheaders.set("Location", "https://example.com");\nreturn new Response(null, { headers });',
      }).map((issue) => issue.rule),
    ).toContain('hosting-redirect');
    expect(
      scanRedirectConfig({
        filename: 'worker.js',
        contents:
          'export default { fetch() { return Response.redirect("https://karaftart.etsy.com", 302); } }',
      }).map((issue) => issue.rule),
    ).toContain('hosting-redirect');
    expect(
      scanRedirectConfig({
        filename: '_worker.js',
        contents:
          'export default { fetch() { return new Response("go", { headers: { Refresh: "0;url=https://example.com" } }); } }',
      }).map((issue) => issue.rule),
    ).toContain('hosting-redirect');
    expect(
      scanRedirectConfig({
        filename: '_headers',
        contents: '/shop\n  Refresh: 0;url=https://example.com\n',
      }).map((issue) => issue.rule),
    ).toContain('hosting-redirect');
  });

  it('fails dynamic Worker redirect destinations and allows a same-origin relative literal', () => {
    expect(
      scanRedirectConfig({
        filename: 'worker/index.ts',
        contents: 'export default { fetch() { return Response.redirect("/mugs/"); } }',
      }),
    ).toEqual([]);
    expect(
      scanRedirectConfig({
        filename: '_worker.js',
        contents: 'export default { fetch() { return Response.redirect(target); } }',
      }).map((issue) => issue.rule),
    ).toContain('hosting-redirect');
    expect(
      scanRedirectConfig({
        filename: '_worker.js',
        contents:
          'export default { fetch() { return new Response(null, { headers: { Location: target } }); } }',
      }).map((issue) => issue.rule),
    ).toContain('hosting-redirect');
    expect(
      scanRedirectConfig({
        filename: 'worker.ts',
        contents:
          'const headers = new Headers();\nheaders.set("Location", env.SHOP_URL);\nreturn new Response(null, { headers });',
      }).map((issue) => issue.rule),
    ).toContain('hosting-redirect');
    expect(
      scanRedirectConfig({
        filename: 'functions/shop.ts',
        contents:
          'export function onRequest() { return new Response(null, { headers: { Location: `/shop` } }); }',
      }).map((issue) => issue.rule),
    ).toContain('hosting-redirect');
    expect(
      scanRedirectConfig({
        filename: 'src/worker.ts',
        contents:
          'const headers = new Headers([["Location", destination]]);\nreturn new Response(null, { headers });',
      }).map((issue) => issue.rule),
    ).toContain('hosting-redirect');
    expect(
      scanRedirectConfig({
        filename: 'worker.js',
        contents:
          'const headers = new Headers([["Location", "https://example.com"]]);\nreturn new Response(null, { headers });',
      }).map((issue) => issue.rule),
    ).toContain('hosting-redirect');
    expect(
      scanRedirectConfig({
        filename: '_headers',
        contents: '/shop\n  Location: /mugs/\n',
      }),
    ).toEqual([]);
  });
});

describe('T-030 scanner hardening fixtures', () => {
  it('fails Worker Location redirects set through bracket calls, shorthand, and assignment', () => {
    expect(
      scanRedirectConfig({
        filename: '_worker.js',
        contents:
          'const headers = new Headers();\nheaders[\'set\'](\'Location\', \'https://example.com\');\nreturn new Response(null, { headers });',
      }).map((issue) => issue.rule),
    ).toContain('hosting-redirect');
    expect(
      scanRedirectConfig({
        filename: 'worker.ts',
        contents:
          'const headers = new Headers();\nheaders["append"]("Location", env.SHOP_URL);\nreturn new Response(null, { headers });',
      }).map((issue) => issue.rule),
    ).toContain('hosting-redirect');
    expect(
      scanRedirectConfig({
        filename: '_worker.js',
        contents:
          'const Location = env.TARGET;\nexport default { fetch() { return new Response(null, { headers: { Location } }); } }',
      }).map((issue) => issue.rule),
    ).toContain('hosting-redirect');
    expect(
      scanRedirectConfig({
        filename: 'worker.js',
        contents:
          'const headers = new Headers();\nheaders[\'Location\'] = \'https://karaftart.etsy.com\';\nreturn new Response(null, { headers });',
      }).map((issue) => issue.rule),
    ).toContain('hosting-redirect');
    expect(
      scanRedirectConfig({
        filename: '_worker.js',
        contents:
          'const headers = new Headers();\nheaders[\'Location\'] = \'/mugs/\';\nreturn new Response(null, { headers });',
      }),
    ).toEqual([]);
  });

  it('routes .cjs Worker files to the Worker scanner', () => {
    expect(isHostingRedirectScanPath('src/worker.cjs')).toBe(true);
    expect(isHostingRedirectScanPath('worker/index.cjs')).toBe(true);
    expect(
      scanRedirectConfig({
        filename: 'worker.cjs',
        contents:
          'module.exports = { fetch() { return new Response(null, { headers: { Location: "https://example.com" } }); } };',
      }).map((issue) => issue.rule),
    ).toContain('hosting-redirect');
    expect(
      scanRedirectConfig({
        filename: 'functions/shop.cjs',
        contents:
          'const headers = new Headers();\nheaders.set("Location", "https://karaftart.etsy.com");\nmodule.exports = { onRequest() { return new Response(null, { headers }); } };',
      }).map((issue) => issue.rule),
    ).toContain('hosting-redirect');
  });

  it('fails Corporation sameAs entries that are not the Etsy shop or allowlisted', () => {
    expect(
      rulesOf(
        compliantPage(
          `<script type="application/ld+json">${JSON.stringify({
            '@type': 'Corporation',
            sameAs: ['https://www.instagram.com/karaftart/'],
          })}</script>`,
        ),
      ),
    ).toContain('json-ld');
    expect(
      rulesOf(
        compliantPage(
          `<script type="application/ld+json">${JSON.stringify({
            '@type': 'Corporation',
            sameAs: [SHOP],
          })}</script>`,
        ),
      ),
    ).not.toContain('json-ld');
  });

  it('fails a notice hidden by content-visibility or an id selector rule', () => {
    expect(
      rulesOf(compliantPage(), {
        css: `
          ${COMPLIANT_CSS}
          .site-footer__notice { content-visibility: hidden; }
        `,
      }),
    ).toContain('footer-notice');
    const html = compliantPage().replace(
      'data-etsy-trademark-notice>',
      'id="etsy-trademark-notice" data-etsy-trademark-notice>',
    );
    expect(
      rulesOf(html, {
        css: `
          ${COMPLIANT_CSS}
          #etsy-trademark-notice { display: none; }
        `,
      }),
    ).toContain('footer-notice');
    expect(
      rulesOf(
        compliantPage().replace(
          'data-etsy-trademark-notice>',
          'style="content-visibility:hidden" data-etsy-trademark-notice>',
        ),
      ),
    ).toContain('footer-notice');
  });
});
