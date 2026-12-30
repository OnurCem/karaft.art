import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { serializeJsonLd } from '../lib/json-ld';

const componentSource = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), 'JsonLd.astro'),
  'utf8',
);

describe('JsonLd', () => {
  it('serializes through serializeJsonLd before writing the script body', () => {
    expect(componentSource).toContain("from '../lib/json-ld'");
    expect(componentSource).toContain('serializeJsonLd(data)');
    expect(componentSource).toContain('type="application/ld+json"');
    expect(componentSource).toContain('set:html={json}');
  });

  it('escapes a </script> payload so the rendered script cannot be broken out of', () => {
    const json = serializeJsonLd({
      name: '</script><img src=x onerror=alert(1)>',
    });
    const html = `<script type="application/ld+json">${json}</script>`;

    expect(html).not.toMatch(/<\/script><img/i);
    expect(html.match(/<\/script>/gi)).toHaveLength(1);
    expect(JSON.parse(json)).toEqual({
      name: '</script><img src=x onerror=alert(1)>',
    });
  });
});
