import { describe, expect, it } from 'vitest';
import { APPROVED_CONTACT_EMAIL, ETSY_TRADEMARK_NOTICE } from '../site';
import {
  formatComplianceIssues,
  isAllowedEtsyHref,
  scanHtmlForEtsyCompliance,
  scanRedirectConfig,
} from './link-compliance';

const NOTICE = ETSY_TRADEMARK_NOTICE;
const SHOP = 'https://karaftart.etsy.com';
const LISTING =
  'https://karaftart.etsy.com/listing/9000000001/speckled-latte-mug';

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
    `);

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

  it('fails a JSON-LD Etsy URL that is not a compliant offer url', () => {
    const sameAs = compliantPage(
      `<script type="application/ld+json">${JSON.stringify({
        '@type': 'Organization',
        sameAs: [SHOP],
      })}</script>`,
    );
    expect(rulesOf(sameAs)).toContain('etsy-url-outside-anchor');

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

  it('fails mailto links while the approved contact address is empty', () => {
    expect(APPROVED_CONTACT_EMAIL).toBe('');
    expect(
      rulesOf(compliantPage('<a href="mailto:studio@example.test">Email</a>')),
    ).toContain('mailto');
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
  });
});
