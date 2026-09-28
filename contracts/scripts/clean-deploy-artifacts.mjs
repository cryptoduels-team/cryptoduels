/**
 * Remove compiled TypeScript artifacts from rocketh scan directories.
 *
 * Deletes only *.js, *.d.ts, and *.map inside contracts/deploy/ and
 * contracts/rocketh/. Never touches a .ts file.
 *
 * Idempotent — running twice produces the same clean result and prints the
 * same summary.
 *
 * Requires no dependencies (Node built-in fs + fs/promises only).
 */

import { readdir, stat, rm } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
// deploy/ and rocketh/ are siblings of scripts/ inside contracts/
const PROJECT_ROOT = dirname(SCRIPT_DIR)

const TARGET_DIRS = ['deploy', 'rocketh']
const DELETABLE_EXTENSIONS = new Set(['.js', '.d.ts', '.map'])

async function* walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true })
  for (const entry of entries) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      yield* walk(full)
    } else {
      yield full
    }
  }
}

let removedCount = 0
const removed = []

for (const subdir of TARGET_DIRS) {
  const target = join(PROJECT_ROOT, subdir)

  let st
  try {
    st = await stat(target)
  } catch {
    console.log(`[warn] ${subdir}/ does not exist — skipping`)
    continue
  }

  if (!st.isDirectory()) {
    console.log(`[warn] ${subdir}/ is not a directory — skipping`)
    continue
  }

  for await (const filePath of walk(target)) {
    // A `.d.ts` file's last extension is `.ts`, which is deliberately not
    // deletable, so matching on the last dot alone silently skipped every type
    // declaration -- the very files the rocketh executor tried to load as
    // scripts. Match the whole suffix instead.
    const ext = filePath.endsWith('.d.ts')
      ? '.d.ts'
      : filePath.substring(filePath.lastIndexOf('.'))
    if (DELETABLE_EXTENSIONS.has(ext)) {
      await rm(filePath)
      removed.push(filePath)
      removedCount++
      console.log(`removed ${filePath}`)
    }
  }
}

if (removedCount === 0) {
  console.log('clean: nothing to remove (already clean)')
} else {
  console.log(`clean: removed ${removedCount} file(s)`)
}