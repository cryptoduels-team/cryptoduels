#!/usr/bin/env node

/**
 * adr-per — valida la seccion PER (Path Erasure Rate) de los ADRs nuevos o
 * modificados en la rama actual.
 *
 * AGENTS.md ya manda: cada ADR evalua PER, y el campo es obligatorio en la
 * plantilla (docs/templates/adr.md). Lo que faltaba era la maquina: un
 * mandato que vive solo en prosa se desobedecia en el primer ADR, y la
 * seccion vacia era indistinguible de la que nadie completo.
 *
 * Alcance: solo ADRs nuevos o modificados entre `git merge-base
 * origin/main HEAD` y HEAD (o pendientes de commit). Los ADRs existentes
 * quedan exentos: son clase D, inmutables por contrato; se superan, no se
 * reescriben.
 *
 * Comprobacion: cada ADR debe declarar `## PER — Path Erasure Rate` con sus
 * cuatro vinietas y ninguna vacia (`<...>` cuenta como vacio).
 *
 * La logica vive en funciones puras exportadas y este fichero es el CLI que
 * las invoca con git y el sistema de ficheros. Los tests
 * (check-adr-per.test.mjs) ejercitan las funciones puras con datos
 * inventados: ni disco, ni git, ni red.
 *
 * Uso:  node scripts/check-adr-per.mjs
 * Salida: 0 si todo es coherente, 1 si hay algun problema (bloquea).
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Encabezado exacto de la seccion, tal y como lo escribe la plantilla. */
export const PER_HEADING = '## PER — Path Erasure Rate';

/** Las cuatro vinietas obligatorias, en el orden de la plantilla. */
export const PER_BULLETS = [
  '**Rutas borradas**',
  '**Rutas restringidas**',
  '**Residual monitorizado**',
  '**Invariantes intactas**',
];

/**
 * Extrae el texto de la seccion PER: de la linea del encabezado hasta el
 * siguiente encabezado `## ` (o el final del documento). Devuelve null si la
 * seccion no existe. `##` a dos `#` evita capturar una seccion anidada `### `.
 */
export function extractPerSection(text) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.trim() === PER_HEADING);
  if (start === -1) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (/^##\s/.test(lines[i])) {
      end = i;
      break;
    }
  }
  return lines.slice(start + 1, end).join('\n');
}

/**
 * Valida el PER de un ADR y devuelve la lista de problemas (vacía si es ok).
 *
 * - Seccion ausente → un problema.
 * - Seccion presente → cada una de las cuatro vinietas debe existir y tener
 *   contenido real tras su marcador: `<...>` cuenta como vacio.
 *
 * El contenido que sigue a la seccion (por ejemplo `## Convenciones`) no
 * afecta: la extraccion se detiene en el siguiente encabezado `## `.
 */
export function validateAdrPer(text) {
  const problems = [];
  const section = extractPerSection(text);
  if (section === null) {
    problems.push(`no declara la seccion "${PER_HEADING}" (obligatoria en docs/templates/adr.md).`);
    return problems;
  }
  for (const marker of PER_BULLETS) {
    const line = section.split('\n').find((l) => l.includes(marker));
    if (!line) {
      problems.push(`la seccion PER falta la vineta ${marker}.`);
      continue;
    }
    const content = line.slice(line.indexOf(marker) + marker.length).trim();
    // El placeholder de la plantilla es `<...>`; el autor suele dejarselo
    // con puntos y comas alrededor. Quitar puntuacion y espacios y, si queda
    // un solo `<...>`, la vineta esta vacia.
    const stripped = content.replace(/<[^>]*>/g, '').replace(/[\s.,;:·|()/-]/g, '');
    if (stripped === '') {
      problems.push(`PER: ${marker} esta vacia o solo lleva placeholder (<...>).`);
    }
  }
  return problems;
}

/**
 * Decision que ADRs hay que validar a partir de la salida de
 * `git diff --name-status <base>..HEAD` (y la de `git status --porcelain`
 * para los nuevos sin commit aún). Pur: ni disco, ni git.
 *
 * - `A`/`M` bajo `docs/adr/` → en el rango.
 * - `docs/adr/` sin historial (`git log` vacio sobre el fichero) → nuevo
 *   pendiente de commit: también en el rango.
 */
export function pickAdrTargets({ changed, adrPaths, hasHistory }) {
  const inRange = new Set(
    changed.filter((c) => c.status === 'A' || c.status === 'M').map((c) => c.path),
  );
  const targets = [...adrPaths].sort((a, b) => a.localeCompare(b));
  for (const p of targets) {
    if (inRange.has(p) || !hasHistory(p)) inRange.add(p);
  }
  return [...inRange];
}

/**
 * Parsea la salida de `git diff --name-status` en `{status, path}[]`, solo
 * A/M (posix paths). Renombrados/eliminaciones no importan: un ADR solo
 * "nuevo o modificado" entra en el rango.
 */
export function parseNameStatus(raw) {
  return raw
    .split('\n')
    .filter(Boolean)
    .map((l) => {
      const [status, path] = l.split('\t');
      return { status, path: (path ?? '').split('\\').join('/') };
    })
    .filter((c) => c.status === 'A' || c.status === 'M');
}

/**
 * Parsea `git status --porcelain -z` y devuelve el conjunto de paths
 * (nuevos y modificados). El prefijo de estado son 2 chars + separador: el
 * path empieza en el char 3 (un `slice(2)` truncaría `docs/` a `ads/`).
 */
export function parsePorcelainPaths(raw) {
  const out = new Set();
  for (const record of raw.split('\0')) {
    if (record.length < 4 || record[2] !== ' ') continue;
    const path = record.slice(3);
    if (path) out.add(path.split('\\').join('/'));
  }
  return [...out];
}

/** Todos los ADRs visibles: los commitados + los del arbol pendiente. */
function visibleAdrPaths() {
  const seen = new Set();
  const add = (p) => {
    if (p.startsWith('docs/adr/') && p.endsWith('.md')) seen.add(p);
  };
  let committed = '';
  try {
    committed = execFileSync('git', ['ls-files', 'docs/adr/'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    });
  } catch {
    committed = '';
  }
  for (const p of committed.split('\n').filter(Boolean)) add(p);
  let pending = '';
  try {
    pending = execFileSync('git', ['status', '--porcelain', '-z'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    });
  } catch {
    pending = '';
  }
  for (const p of parsePorcelainPaths(pending)) add(p);
  return [...seen];
}

/** ¿Tiene el ADR commits? `git log -1` sobre el fichero. */
function hasAdrHistory(relPath) {
  try {
    const out = execFileSync('git', ['log', '-1', '--format=%H', '--', relPath], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    }).trim();
    return out.length > 0;
  } catch {
    // sin historial verificable → se trata como nuevo (el gate manda)
    return false;
  }
}

function main() {
  let base;
  try {
    base = execFileSync('git', ['merge-base', 'origin/main', 'HEAD'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    }).trim();
  } catch {
    console.warn(
      'ADR-PER: no se pudo resolver origin/main — gate no evaluado en este commit (ver PATH / fetch).',
    );
    return;
  }
  let out = '';
  try {
    out = execFileSync('git', ['diff', '--name-status', `${base}..HEAD`], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    });
  } catch {
    console.warn('ADR-PER: git diff fallo — gate no evaluado en este commit.');
    return;
  }
  const changed = parseNameStatus(out).filter(
    (c) => c.path.startsWith('docs/adr/') && c.path.endsWith('.md'),
  );

  const adrPaths = visibleAdrPaths();
  const targets = pickAdrTargets({ changed, adrPaths, hasHistory: hasAdrHistory });

  if (targets.length === 0) {
    console.log('✔ ADR-PER: nada que validar — ningun ADR nuevo o modificado en la rama.');
    return;
  }

  const problems = [];
  for (const rel of targets) {
    const abs = join(REPO_ROOT, ...rel.split('/'));
    if (!existsSync(abs)) {
      problems.push(
        `${rel}: el fichero no existe en el arbol; no se puede validar su seccion PER.`,
      );
      continue;
    }
    const text = readFileSync(abs, 'utf8');
    for (const p of validateAdrPer(text)) {
      problems.push(`${basename(rel)}: ${p}`);
    }
  }

  if (problems.length > 0) {
    console.error(
      'ADR-PER: la seccion PER (Path Erasure Rate) de un ADR nuevo o modificado no es coherente.\n',
    );
    for (const p of problems) console.error(`  - ${p}`);
    console.error(
      `\n${problems.length} problema(s). Plantilla de referencia: docs/templates/adr.md — ` +
        `la seccion es obligatoria para cada ADR nuevo (AGENTS.md §Seguridad).`,
    );
    process.exit(1);
  }

  console.log(`✔ ADR-PER: ${targets.length} ADR(s) nuevos o modificados con seccion PER completa.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main();
}
