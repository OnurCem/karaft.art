import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const piecesDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../content/pieces',
);

describe('committed overlay care confirmations', () => {
  it('does not record owner confirmation on the synthetic speckled mug or pairs demo cup', async () => {
    for (const slug of ['speckled-latte-mug', 'pairs-demo-cup'] as const) {
      const raw = await readFile(path.join(piecesDir, `${slug}.md`), 'utf8');
      expect(raw, slug).not.toMatch(/careConfirmedBy/);
      expect(raw, slug).not.toMatch(/careConfirmedAt/);
    }
  });
});
