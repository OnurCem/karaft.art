/**
 * Prepare a production logo SVG for inline decorative use inside a named link.
 * The source files carry their own accessible name; the header and footer
 * links already expose `aria-label="Karaft Art home"`.
 */
export function decorativeBrandLogoSvg(svg: string): string {
  if (!svg.includes('<svg')) {
    throw new Error('Brand logo source is not an SVG document');
  }
  if (!svg.includes('fill="currentColor"')) {
    throw new Error('Brand logo SVG must fill with currentColor');
  }

  return svg
    .replace(/\srole="img"/g, '')
    .replace(/\saria-label="[^"]*"/g, '')
    .replace(/<title>[^<]*<\/title>/g, '')
    .replace(
      '<svg ',
      '<svg aria-hidden="true" focusable="false" ',
    );
}
