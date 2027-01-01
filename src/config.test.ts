import { describe, expect, it } from 'vitest';
import config from '../astro.config.mjs';

describe('astro config', () => {
  it('uses the production site URL and trailing slashes', () => {
    expect(config.site).toBe('https://karaft.art');
    expect(config.base).toBe('/');
    expect(config.trailingSlash).toBe('always');
  });
});
