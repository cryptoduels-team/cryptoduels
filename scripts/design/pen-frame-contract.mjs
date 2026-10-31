#!/usr/bin/env node
/**
 * Extract the layout contract of a frame from the Pen master.
 *
 * The app may never read a `.pen` (design/README.md), so this is a development
 * tool, not a build input: it prints the geometry a frame demands, and the frame
 * test inlines those numbers as expectations. Run it when a frame is about to be
 * implemented, never during a build or a test.
 *
 *   node scripts/design/pen-frame-contract.mjs 01
 *   node scripts/design/pen-frame-contract.mjs 01 --depth 3
 *
 * Contract keys mirror the Pen node properties so the mapping to CSS is direct:
 * `layout` → flex direction, `gap` → gap, `padding` → [top, right, bottom, left],
 * `width`/`height` may be `fill_container` (grow) or a number (fixed).
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const MASTER = resolve(here, '../../design/cryptoduels-master.pen');

const LAYOUT_KEYS = [
  'layout',
  'gap',
  'padding',
  'width',
  'height',
  'justifyContent',
  'alignItems',
  'fill',
  'stroke',
  'strokeWidth',
  'cornerRadius',
  'content',
  'fontSize',
  'fontWeight',
  'ref',
];

function contract(node, depth) {
  const out = { name: node.name, type: node.type };
  for (const key of LAYOUT_KEYS) {
    if (node[key] !== undefined) out[key] = node[key];
  }
  if (depth > 0 && Array.isArray(node.children)) {
    out.children = node.children.map((child) => contract(child, depth - 1));
  }
  return out;
}

function main() {
  const [frameQuery, ...rest] = process.argv.slice(2);
  if (!frameQuery) {
    console.error('Usage: pen-frame-contract.mjs <frame name or number> [--depth N]');
    process.exit(2);
  }
  const depthIndex = rest.indexOf('--depth');
  const depth = depthIndex >= 0 ? Number(rest[depthIndex + 1]) : 2;

  const doc = JSON.parse(readFileSync(MASTER, 'utf8'));
  const frames = (doc.children ?? []).filter((node) => node.type === 'frame');
  const padded = frameQuery.padStart(2, '0');
  const frame = frames.find((node) => node.name.startsWith(`${padded} `));

  if (!frame) {
    console.error(`No frame "${frameQuery}". Available: ${frames.map((f) => f.name).join(' | ')}`);
    process.exit(1);
  }
  console.log(JSON.stringify(contract(frame, depth), null, 2));
}

main();
