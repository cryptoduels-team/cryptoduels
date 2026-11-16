/**
 * "Is this file the entry point?" across platforms.
 *
 * The hand-rolled comparison `import.meta.url === \`file://${process.argv[1]}\``
 * silently answers false on Windows, so a script run from the command line does
 * nothing and exits 0 — the worst failure shape, because it looks like success.
 * It broke twice in this repository before becoming a helper.
 *
 * Uses `pathToFileURL`, which encodes drive letters, spaces and backslashes the
 * way the runtime does, so the comparison works wherever node runs.
 */

import { pathToFileURL } from 'node:url';

/** True when the module was executed directly rather than imported. */
export function isMain(importMetaUrl, argv = process.argv) {
  const entry = argv[1];
  if (!entry) return false;
  return importMetaUrl === pathToFileURL(entry).href;
}
