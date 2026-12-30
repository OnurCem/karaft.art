const JSON_LD_ESCAPE: Record<string, string> = {
  '<': '\\u003c',
  '>': '\\u003e',
  '&': '\\u0026',
  '\u2028': '\\u2028',
  '\u2029': '\\u2029',
};

/**
 * Serialize a value as JSON that is safe to embed in an HTML
 * `<script type="application/ld+json">` tag. Escapes `<`, `>`, `&`,
 * U+2028 and U+2029 so a payload cannot close the script element or
 * break JavaScript parsers.
 */
export function serializeJsonLd(data: unknown): string {
  const json = JSON.stringify(data);
  if (json === undefined) {
    throw new TypeError('JSON-LD data must be JSON-serializable');
  }

  return json.replace(/[<>&\u2028\u2029]/g, (char) => JSON_LD_ESCAPE[char] ?? char);
}
