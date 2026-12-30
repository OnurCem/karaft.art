import { describe, expect, it } from 'vitest';
import { serializeJsonLd } from './json-ld';

describe('serializeJsonLd', () => {
  it('escapes a </script> payload so it cannot close a script tag', () => {
    const payload = {
      '@type': 'WebSite',
      name: '</script><script>alert(1)</script>',
    };

    const serialized = serializeJsonLd(payload);

    expect(serialized).not.toContain('</script>');
    expect(serialized).not.toContain('<');
    expect(serialized).not.toContain('>');
    expect(serialized).toContain('\\u003c/script\\u003e');
    expect(JSON.parse(serialized)).toEqual(payload);
  });

  it('escapes ampersands and line/paragraph separators', () => {
    const payload = {
      note: 'A & B',
      line: 'before\u2028after',
      para: 'before\u2029after',
    };

    const serialized = serializeJsonLd(payload);

    expect(serialized).not.toContain('&');
    expect(serialized).not.toContain('\u2028');
    expect(serialized).not.toContain('\u2029');
    expect(serialized).toContain('\\u0026');
    expect(serialized).toContain('\\u2028');
    expect(serialized).toContain('\\u2029');
    expect(JSON.parse(serialized)).toEqual(payload);
  });

  it('rejects values that JSON cannot serialize', () => {
    expect(() => serializeJsonLd(undefined)).toThrow(TypeError);
  });
});
