/** @type {import('@lhci/cli').Config} */
module.exports = {
  ci: {
    collect: {
      // Serve the fixture `dist/` build with LHCI's static server so this job
      // does not collide with `astro preview` (Astro allows only one preview).
      staticDistDir: './dist',
      url: [
        'http://localhost/',
        'http://localhost/mugs/',
        'http://localhost/pieces/speckled-latte-mug/',
      ],
      numberOfRuns: 3,
      settings: {
        // Mobile is Lighthouse's default preset; set it explicitly for CI.
        formFactor: 'mobile',
        screenEmulation: {
          mobile: true,
          width: 412,
          height: 823,
          deviceScaleFactor: 1.75,
          disabled: false,
        },
        throttlingMethod: 'simulate',
        blockedUrlPatterns: [
          '*://etsy.com/*',
          '*://*.etsy.com/*',
          '*://etsystatic.com/*',
          '*://*.etsystatic.com/*',
        ],
        chromeFlags: '--no-sandbox --disable-gpu --disable-dev-shm-usage',
      },
    },
    assert: {
      aggregationMethod: 'median',
      assertions: {
        'categories:performance': ['error', { minScore: 0.95 }],
        'categories:accessibility': ['error', { minScore: 0.95 }],
        'categories:best-practices': ['error', { minScore: 0.95 }],
        'categories:seo': ['error', { minScore: 0.95 }],
        'cumulative-layout-shift': ['error', { maxNumericValue: 0 }],
      },
    },
    upload: {
      target: 'filesystem',
      outputDir: './lighthouse-reports',
      reportFilenamePattern:
        '%%HOSTNAME%%-%%PATHNAME%%-%%DATETIME%%.report.%%EXTENSION%%',
    },
  },
};
