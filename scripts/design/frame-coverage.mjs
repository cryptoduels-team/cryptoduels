#!/usr/bin/env node
/**
 * Coverage check: does the code still contain what the frame says?
 *
 * Frame replication fails in a specific, boring way: the layout gets rebuilt but
 * a region's copy never lands, or lands paraphrased. This walks a frame in the
 * Pen master, collects its text content, and looks for each string in the source
 * folders that should render it. It is evidence, not a proxy: a string that is
 * absent from the files cannot be on screen.
 *
 * It cannot prove geometry — that is `pen-frame-contract.mjs` plus a DOM
 * measurement. It proves the frame's substance is present.
 *
 *   node scripts/design/frame-coverage.mjs
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(here, '../..');
const MASTER = resolve(ROOT, 'design/cryptoduels-master.pen');

const FRAME_FOLDERS = {
  '01': ['apps/web/src/lobby'],
  '02': ['apps/web/src/matchmaking'],
  '03': ['apps/web/src/matchmaking'],
  '04': ['apps/web/src/duels'],
  '05': ['apps/web/src/duels'],
  '06': ['apps/web/src/duels'],
  '07': ['apps/web/src/wallet'],
  '08': ['apps/web/src/wallet'],
  '09': ['apps/web/src/wallet'],
  10: ['apps/web/src/history', 'apps/web/app/(app)/history'],
  11: [
    'apps/web/src/games',
    'apps/web/app/(app)/games',
    // The game cards' names and descriptions are the shared GAME_META constants,
    // not local copy: the same strings render on /games and /practice.
    'packages/shared/src/constants',
  ],
  12: ['apps/web/src/practice', 'apps/web/app/(app)/practica'],
  13: ['apps/web/src/landing', 'apps/web/app/page.tsx'],
  14: ['apps/web/src/landing'],
  15: ['apps/web/src/landing'],
  16: ['apps/web/src/landing'],
  17: ['apps/web/src/lobby', 'apps/web/src/shared/ui'],
  18: ['apps/web/src/duels', 'apps/web/src/shared/ui'],
  19: ['apps/web/src/wallet', 'apps/web/src/shared/ui'],
};

const SHELL = new Set(['Nav', 'Ticker']);

const norm = (text) => text.replace(/\s+/g, ' ').trim().toLowerCase();

function collectTexts(node, out) {
  // The nav and ticker are the shared shell, not this frame's own content.
  if (SHELL.has(node.name)) return out;
  if (node.type === 'text' && typeof node.content === 'string') {
    const text = node.content.trim();
    if (text.length >= 8) out.add(text);
  }
  for (const child of node.children ?? []) collectTexts(child, out);
  return out;
}

function sourceOf(folders) {
  let blob = '';
  for (const folder of folders) {
    const base = join(ROOT, folder);
    // An entry may be a folder or a single route file (page.tsx): route files
    // carry real copy, and ignoring them made whole frames look empty.
    let isFile = false;
    try {
      isFile = statSync(base).isFile();
    } catch {
      continue;
    }
    if (isFile) {
      blob += readFileSync(base, 'utf8');
      continue;
    }
    let entries;
    try {
      entries = readdirSync(base, { recursive: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = join(base, String(entry));
      if (!statSync(full).isFile()) continue;
      if (!/\.(tsx?|jsx?)$/.test(full)) continue;
      if (/\.test\.|\.spec\./.test(full)) continue;
      blob += readFileSync(full, 'utf8');
    }
  }
  return blob;
}

const doc = JSON.parse(readFileSync(MASTER, 'utf8'));
const frames = (doc.children ?? []).filter((node) => node.type === 'frame');

let totalMissing = 0;
for (const [prefix, folders] of Object.entries(FRAME_FOLDERS)) {
  const frame = frames.find((node) => node.name.startsWith(`${prefix} `));
  if (!frame) {
    console.log(`${prefix}  FRAME NOT FOUND`);
    continue;
  }
  const all = [...collectTexts(frame, new Set())];
  // A string carrying a number is illustrative data from the design; the app must
  // compute it, never hardcode it, so its absence is correct.
  const texts = all.filter((text) => !/\d/.test(text));
  const dataTexts = all.length - texts.length;
  const blob = sourceOf(folders);
  // JSX wraps long strings across lines and the design shouts in capitals while
  // the repo renders sentence case, so both sides are normalised before matching.
  const haystack = norm(blob);
  const missing = texts.filter((text) => !haystack.includes(norm(text)));
  totalMissing += missing.length;
  const mark = missing.length === 0 ? 'OK  ' : 'GAP ';
  console.log(
    `${mark}${prefix} ${String(texts.length - missing.length).padStart(3)}/${String(texts.length).padStart(3)} copia · ${String(dataTexts).padStart(2)} datos  ${frame.name}`,
  );
  for (const text of missing.slice(0, 4)) {
    console.log(`      falta: «${text.slice(0, 72)}»`);
  }
}
console.log(`\n${totalMissing} cadenas del diseño ausentes del código.`);
