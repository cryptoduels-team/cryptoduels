/**
 * `z.file()` — Zod 4 file validation schema.
 *
 * Validates File objects (browser API) with size and MIME constraints.
 *
 * @security WARNING: `.mime()` validates the MIME type DECLARED by the
 * client — it does NOT verify magic bytes (content signature). The
 * CryptoDuels project requires magic-byte validation as the real
 * security layer. `z.file()` is layer 1 (UX), magic bytes are layer 2.
 *
 * @see .opencode/skills/zod-4/SKILL.md §z.file()
 */

import { z } from 'zod';

/**
 * Create a file schema with optional size and MIME constraints.
 *
 * @example
 * const upload = fileSchema().min(1000).max(5_000_000).mime(['image/png'])
 * upload.parse(new File([content], 'photo.png', { type: 'image/png' }))
 *
 * @returns A ZodFile schema — chain `.min()`, `.max()`, `.mime()` for constraints.
 */
export function fileSchema() {
  return z.file();
}

/**
 * Avatar upload schema — 1KB to 5MB, PNG or JPEG only.
 *
 * @security This validates the declared MIME type only. For production
 * avatar uploads, verify magic bytes (PNG: 89 50 4E 47, JPEG: FF D8 FF)
 * as a second layer before storing the file.
 */
export const avatarUploadSchema = z
  .file()
  .min(1_000, 'Avatar must be at least 1KB')
  .max(5_000_000, 'Avatar must be under 5MB')
  .mime(['image/png', 'image/jpeg'], 'Avatar must be PNG or JPEG');
