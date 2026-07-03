import { describe, expect, it } from 'vitest';
import { z } from 'zod';

describe('z.file()', () => {
  it('creates a file schema that validates size constraints', () => {
    const schema = z.file().min(1_000).max(5_000_000);
    const validFile = new File(['x'.repeat(2000)], 'test.png', {
      type: 'image/png',
    });
    const result = schema.safeParse(validFile);
    expect(result.success).toBe(true);
  });

  it('rejects files smaller than minimum', () => {
    const schema = z.file().min(1_000);
    const tinyFile = new File(['x'.repeat(100)], 'tiny.png', {
      type: 'image/png',
    });
    const result = schema.safeParse(tinyFile);
    expect(result.success).toBe(false);
  });

  it('rejects files larger than maximum', () => {
    const schema = z.file().max(500);
    const bigFile = new File(['x'.repeat(1000)], 'big.png', {
      type: 'image/png',
    });
    const result = schema.safeParse(bigFile);
    expect(result.success).toBe(false);
  });

  it('validates MIME types when specified', () => {
    const schema = z.file().mime(['image/png', 'image/jpeg']);
    const pngFile = new File(['x'.repeat(100)], 'photo.png', {
      type: 'image/png',
    });
    const webpFile = new File(['x'.repeat(100)], 'photo.webp', {
      type: 'image/webp',
    });

    expect(schema.safeParse(pngFile).success).toBe(true);
    expect(schema.safeParse(webpFile).success).toBe(false);
  });
});
