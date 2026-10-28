#!/usr/bin/env node
/**
 * Design-canvas audit and fingerprint.
 *
 *   node design/tools/pen-audit.mjs report <file.pen>
 *   node design/tools/pen-audit.mjs fingerprint <file.pen> > before.json
 *   node design/tools/pen-audit.mjs compare <before.json> <file.pen>
 *
 * `report` lists the token-model debt (hardcoded values, unused variables,
 * component instances, themes). `compare` proves a refactor changed the token
 * model without changing a single rendered value: it resolves every node's
 * fill/stroke/font/radius under its inherited theme, keyed by node id, and
 * fails on any difference.
 */
import fs from 'node:fs';

const PROPS = ['fill', 'stroke', 'fontFamily', 'fontSize', 'fontWeight', 'cornerRadius'];

/** Resolve one property value under a theme stack (later axes win). */
function resolve(value, theme, variables) {
  if (typeof value !== 'string' || !value.startsWith('$')) return value;
  const def = variables[value.slice(1)];
  if (!def) return value;
  const entries = Array.isArray(def.value) ? def.value : [{ value: def.value }];
  let out = entries[0]?.value;
  for (const entry of entries) {
    const axes = entry.theme ? Object.entries(entry.theme) : [];
    if (axes.every(([axis, wanted]) => theme[axis] === wanted)) out = entry.value;
  }
  return out;
}

function walk(nodes, theme, variables, visit) {
  for (const node of nodes || []) {
    const next = node.theme ? { ...theme, ...node.theme } : theme;
    visit(node, next);
    walk(node.children, next, variables, visit);
  }
}

function load(file) {
  const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  return { doc, variables: doc.variables || {} };
}

function report(file) {
  const { doc, variables } = load(file);
  const declared = new Set(Object.keys(variables));
  const used = new Set();
  const literals = new Map();
  const unknown = new Set();
  let nodes = 0;
  let reusable = 0;
  const refs = new Set();

  walk(
    (doc.children || []).filter((child) => !/^99 —/.test(child.name || '')),
    {},
    variables,
    (node) => {
      nodes++;
      if (node.reusable) reusable++;
      if (node.type === 'ref') refs.add(node.ref);
      for (const prop of PROPS) {
        const value = node[prop];
        if (typeof value !== 'string') continue;
        if (value.startsWith('$')) {
          const name = value.slice(1);
          used.add(name);
          if (!declared.has(name)) unknown.add(name);
        } else if (prop === 'fill' || prop === 'stroke') {
          literals.set(value.toUpperCase(), (literals.get(value.toUpperCase()) || 0) + 1);
        }
      }
    },
  );

  const tokens = [...declared].filter((name) => {
    const def = variables[name];
    return def.type === 'color' && typeof def.value === 'string';
  });
  const hexToToken = new Map(tokens.map((name) => [variables[name].value.toUpperCase(), name]));
  const replaceable = [...literals].filter(([hex]) => hexToToken.has(hex));

  const lines = [
    `nodes: ${nodes} (v1 archive frame excluded)`,
    `variables declared: ${declared.size} (${declared.size - used.size} never used)`,
    `unknown $refs: ${unknown.size}`,
    `reusable components: ${reusable}`,
    `component instances (ref nodes): ${refs.size}`,
    `themes: ${doc.themes ? JSON.stringify(doc.themes) : '(none)'}`,
    `hardcoded hex equal to a token: ${replaceable.length} distinct, ${replaceable.reduce((s, r) => s + r[1], 0)} occurrences`,
    `hardcoded hex not mapped to a token: ${literals.size - replaceable.length} distinct, ${[...literals].filter(([h]) => !hexToToken.has(h)).reduce((s, r) => s + r[1], 0)} occurrences`,
  ];
  if (unknown.size) lines.push(`undeclared: ${[...unknown].join(', ')}`);
  console.log(lines.join('\n'));
}

function fingerprint(file) {
  const { doc, variables } = load(file);
  const out = {};
  walk(doc.children, {}, variables, (node, theme) => {
    const resolved = {};
    for (const prop of PROPS) {
      if (node[prop] !== undefined) resolved[prop] = resolve(node[prop], theme, variables);
    }
    out[node.id] = resolved;
  });
  return out;
}

function compare(beforeFile, afterFile) {
  const before = JSON.parse(fs.readFileSync(beforeFile, 'utf8'));
  const after = fingerprint(afterFile);
  const failures = [];
  const ids = new Set([...Object.keys(before), ...Object.keys(after)]);
  for (const id of ids) {
    if (!after[id]) {
      failures.push(`removed node ${id}`);
      continue;
    }
    if (!before[id]) {
      failures.push(`added node ${id}`);
      continue;
    }
    for (const prop of PROPS) {
      const a = JSON.stringify(before[id][prop]);
      const b = JSON.stringify(after[id][prop]);
      if (a !== b) failures.push(`${id} ${prop}: ${a} -> ${b}`);
    }
  }
  if (failures.length) {
    console.error(`DRIFT: ${failures.length} rendered value(s) changed`);
    for (const f of failures.slice(0, 40)) console.error(`  ${f}`);
    process.exitCode = 1;
    return;
  }
  console.log(`OK: ${ids.size} nodes, every rendered value identical`);
}

const [mode, a, b] = process.argv.slice(2);
if (mode === 'report') report(a);
else if (mode === 'fingerprint') console.log(JSON.stringify(fingerprint(a)));
else if (mode === 'compare') compare(a, b);
else {
  console.error('usage: report <file> | fingerprint <file> | compare <before.json> <after.pen>');
  process.exitCode = 2;
}
