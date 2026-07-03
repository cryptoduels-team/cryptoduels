import { z } from 'zod';

/**
 * Creates a file validation schema using `z.file()`.
 *
 * Supports size constraints (`.min()` / `.max()`) and MIME type validation.
 *
 * @security `z.file().mime()` validates the **declared** MIME type from the client,
 * NOT the actual file content. For production security, require magic byte validation
 * as a second layer. See `blockchain-game-security`.
 *
 * @example
 * const upload = fileSchema().min(1_000).max(5_000_000).mime(['image/png']);
 */
export function fileSchema() {
  return z.file();
}