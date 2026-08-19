import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { avatarUploadSchema, fileSchema } from './file.js';

describe('fileSchema', () => {
  it('accepts a valid File', () => {
    const file = new File(['content'], 'test.png', { type: 'image/png' });
    const result = fileSchema().safeParse(file);
    expect(result.success).toBe(true);
  });

  it('rejects non-File values', () => {
    expect(fileSchema().safeParse('not a file').success).toBe(false);
    expect(fileSchema().safeParse(42).success).toBe(false);
    expect(fileSchema().safeParse(null).success).toBe(false);
    expect(fileSchema().safeParse({}).success).toBe(false);
  });

  it('enforces minimum size', () => {
    const minSchema = fileSchema().min(100);
    const tinyFile = new File(['x'], 'tiny.txt', { type: 'text/plain' });
    expect(minSchema.safeParse(tinyFile).success).toBe(false);
  });

  it('enforces maximum size', () => {
    const maxSchema = fileSchema().max(10);
    const bigFile = new File(['x'.repeat(100)], 'big.txt', { type: 'text/plain' });
    expect(maxSchema.safeParse(bigFile).success).toBe(false);
  });

  it('validates MIME type', () => {
    const imageSchema = fileSchema().mime(['image/png', 'image/jpeg']);
    const pngFile = new File(['data'], 'photo.png', { type: 'image/png' });
    const txtFile = new File(['data'], 'doc.txt', { type: 'text/plain' });
    expect(imageSchema.safeParse(pngFile).success).toBe(true);
    expect(imageSchema.safeParse(txtFile).success).toBe(false);
  });
});

describe('avatarUploadSchema', () => {
  it('accepts valid PNG avatar', () => {
    const content = new Uint8Array(2000);
    const file = new File([content], 'avatar.png', { type: 'image/png' });
    expect(avatarUploadSchema.safeParse(file).success).toBe(true);
  });

  it('accepts valid JPEG avatar', () => {
    const content = new Uint8Array(2000);
    const file = new File([content], 'avatar.jpg', { type: 'image/jpeg' });
    expect(avatarUploadSchema.safeParse(file).success).toBe(true);
  });

  it('rejects file too large', () => {
    const content = new Uint8Array(6_000_000);
    const file = new File([content], 'big.png', { type: 'image/png' });
    expect(avatarUploadSchema.safeParse(file).success).toBe(false);
  });

  it('rejects wrong MIME type', () => {
    const content = new Uint8Array(2000);
    const file = new File([content], 'doc.txt', { type: 'text/plain' });
    expect(avatarUploadSchema.safeParse(file).success).toBe(false);
  });

  it('rejects empty file', () => {
    const file = new File([], 'empty.png', { type: 'image/png' });
    expect(avatarUploadSchema.safeParse(file).success).toBe(false);
  });
});
