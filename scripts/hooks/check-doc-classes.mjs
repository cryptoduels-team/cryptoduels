#!/usr/bin/env node

/**
 * doc-classifier — verifica que la taxonomia de documentos es coherente.
 *
 * La taxonomia de docs/README.md define cuatro clases con contratos distintos:
 *
 *   N - Norma.       Como DEBE ser. Manda sobre el codigo.
 *   F - Ficha tecnica. Que ES hoy, con fecha. La realidad manda.
 *   R - Recetario.   Como se hace paso a paso.
 *   D - Decision.    ADR: por que se eligio esto. Inmutable.
 *
 * El problema que este script evita: una taxonomia que se aplica a mano se pudre. Un documento
 * nuevo nace sin clase, el indice y la cabecera se desincronizan, y alguien lee una foto del
 * codigo creyendo que es una norma. Eso ya ocurrio en este arbol: un documento de arquitectura
 * llevaba dentro un contador de archivos, y dos documentos se contradecian sobre la version del
 * compilador.
 *
 * Comprobaciones:
 *   1. Todo documento de docs/product/ declara su clase en la cabecera.
 *   2. La clase de la cabecera coincide con la del indice en docs/README.md.
 *   3. La columna "Ultima verificacion" del indice coincide con el ultimo commit que toco el
 *      documento. Una fecha escrita a mano se queda vieja sin avisar.
 *   4. Las constituciones de dominio son clase N: son invariantes permanentes, no estado medido.
 *   5. Ningun ADR (clase D) aparece en las tablas de clase N, F o R: son inmutables.
 *
 * Uso:  node scripts/hooks/check-doc-classes.mjs
 * Salida: 0 si todo es coherente, 1 si hay algun problema (bloquea el commit).
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DOCS_ROOT = join(REPO_ROOT, 'docs');
const PRODUCT_DIR = join(DOCS_ROOT, 'product');
const INDEX_PATH = join(REPO_ROOT, 'docs', 'README.md');
const CONSTITUTIONS_DIR = join(REPO_ROOT, 'docs', 'constitutions');
const ADR_DIR = join(REPO_ROOT, 'docs', 'adr');

/** Clases validas, con la etiqueta que aparece en el indice. */
const CLASSES = new Set(['N', 'F', 'R', 'D']);

const problems = [];
const fail = (msg) => problems.push(msg);

/** Extrae la clase declarada en la cabecera de un documento. */
function readDeclaredClass(filePath) {
  const text = readFileSync(filePath, 'utf8');
  // Solo la cabecera: las primeras lineas hasta el primer separador o 15 lineas.
  const header = text.split('\n').slice(0, 15).join('\n');
  const match = header.match(/\*\*Clase(?::)?\s+([NFRD])\b/);
  return match ? match[1] : null;
}

/** Extrae la version declarada en la cabecera. */
function readDeclaredVersion(filePath) {
  const text = readFileSync(filePath, 'utf8');
  const header = text.split('\n').slice(0, 15).join('\n');
  const match = header.match(/Versi[oó]n\s+\*\*([0-9.]+)\*\*/);
  return match ? match[1] : null;
}

/** Normaliza separadores: git usa "/", join() en Windows produce "\". */
const toPosix = (p) => p.split('\\').join('/');

/** Fecha del ultimo commit que toco un fichero, en el repo. */
function lastChangeDate(relPath) {
  try {
    const out = execFileSync('git', ['log', '-1', '--format=%cs', '--', relPath], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    }).trim();
    return out || null;
  } catch {
    return null;
  }
}

/** Rutas modificadas o staged ahora mismo (cambian de fecha al commitear). */
function pendingChangePaths() {
  const out = new Set();
  try {
    const raw = execFileSync('git', ['status', '--porcelain', '--untracked-files=no', '-z'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    });
    for (const entry of raw.split('\0')) {
      if (entry.length < 4) continue;
      // Formato: XY <ruta>. Los espacios iniciales se conservan.
      const path = toPosix(entry.slice(3).trim());
      if (path) out.add(path);
    }
  } catch {
    /* si git falla, no hay cambios pendientes que comprobar */
  }
  return out;
}

/** Fecha de hoy segun el reloj del sistema (ISO). */
function today() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Normaliza una fecha del indice quitando el marcador "(partial)". */
function normaliseDate(indexed) {
  if (!indexed) return null;
  return indexed.replace(/\s*\(partial\)$/, '');
}

// --- 1 y 2: cada documento de producto declara su clase, y coincide con el indice ---
const indexText = readFileSync(INDEX_PATH, 'utf8');
const indexLines = indexText.split('\n');

const productFiles = readdirSync(PRODUCT_DIR)
  .filter((f) => f.endsWith('.md'))
  .map((f) => join(PRODUCT_DIR, f));

for (const filePath of productFiles) {
  const fileName = basename(filePath);
  const declared = readDeclaredClass(filePath);

  if (!declared) {
    fail(
      `${fileName}: no declara su clase en la cabecera. Añade "Clase: N" (o F, R) junto a la version.`,
    );
    continue;
  }

  if (!readDeclaredVersion(filePath)) {
    fail(`${fileName}: no declara su version en la cabecera. Una clase sin version no caduca.`);
  }

  if (!CLASSES.has(declared)) {
    fail(`${fileName}: clase "${declared}" no es valida. Validas: ${[...CLASSES].join(', ')}.`);
    continue;
  }

  // La fila del indice: "| **N** — [product/NOMBRE.md](product/NOMBRE.md) | ... | fecha |"
  const indexLine = indexLines.find((l) => l.includes(`[product/${fileName}]`));
  if (!indexLine) {
    fail(`${fileName}: no aparece en el indice de docs/README.md.`);
    continue;
  }

  const cells = indexLine.split('|').map((c) => c.trim());
  const label = cells[2] ?? '';

  // El mapa de clases ("| **N — Norma** | ... |") y la fila del indice ("| [product/X] | ...")
  // son formatos distintos; solo se comprueba la fila que empieza por el enlace al documento.
  const labelled = label.match(/^\*\*([NFRD])\*\*/);
  if (!labelled) {
    fail(
      `${fileName}: la fila del indice no empieza por una clase (**N**, **F**, **R**). ` +
        `Revisala: el contrato de la clase es lo que dice quien lee.`,
    );
    continue;
  }

  if (labelled[1] !== declared) {
    fail(
      `${fileName}: la cabecera dice clase ${declared} pero el indice dice ${labelled[1]}. ` +
        `Uno de los dos esta desactualizado.`,
    );
  }
}

// --- 3: las fechas del indice son las fechas reales de ultimo cambio ---
// Un documento que se toca hoy se verifica hoy: la columna del indice se llama
// "Ultima verificacion", no "ultimo commit". Por eso un documento con cambios
// pendientes espera la fecha de hoy, no la de su ultimo commit.
const pending = pendingChangePaths();
const todayIso = today();

for (const line of indexLines) {
  if (!line.includes('[product/') && !line.includes('[constitutions/')) continue;
  const cells = line.split('|').map((c) => c.trim());
  const link = cells[1] ?? '';
  const indexedDate = cells[3] ?? '';

  const pathMatch = link.match(/\(([^)]+\.md)\)/);
  if (!pathMatch) continue;

  const relPath = pathMatch[1];
  // Las rutas del indice son relativas a docs/, no a la raiz del repositorio.
  const absPath = join(DOCS_ROOT, relPath);
  if (!existsSync(absPath)) continue;

  const gitDate = lastChangeDate(join('docs', relPath));
  if (!gitDate) continue;

  const expected = pending.has(toPosix(join('docs', relPath))) ? todayIso : gitDate;
  const normalised = normaliseDate(indexedDate);
  if (normalised && normalised !== expected) {
    fail(
      `${relPath}: el indice dice "${indexedDate}" pero la ultima verificacion es ${expected}. ` +
        `Las fechas no se escriben a mano: se leen de git (o son hoy, si acabas de tocar el ` +
        `documento).`,
    );
  }
}

// --- 4: las constituciones son clase N ---
if (existsSync(CONSTITUTIONS_DIR)) {
  for (const fileName of readdirSync(CONSTITUTIONS_DIR).filter((f) => f.endsWith('.md'))) {
    const line = indexLines.find((l) => l.includes(`[constitutions/${fileName}]`));
    if (!line) {
      fail(`constitutions/${fileName}: no aparece en el indice de docs/README.md.`);
      continue;
    }
    if (!/\*\*N\*\*/.test(line)) {
      fail(
        `constitutions/${fileName}: debe ser clase N. Las constituciones son invariantes ` +
          `permanentes, no estado medido.`,
      );
    }
  }
}

// --- 5: ningun ADR aparece en las tablas de clase N, F o R ---
if (existsSync(ADR_DIR)) {
  const adrFiles = readdirSync(ADR_DIR).filter((f) => f.endsWith('.md'));
  for (const adrFile of adrFiles) {
    const inIndex = indexLines.find((l) => l.includes(`adr/${adrFile}`));
    if (inIndex && /\*\*(N|F|R)\*\*/.test(inIndex)) {
      fail(
        `adr/${adrFile}: un ADR es clase D (inmutable). Si aparece con otra clase en el ` +
          `indice, está mal.`,
      );
    }
  }
}

// --- resultado ---
if (problems.length > 0) {
  console.error('Doc-classifier: la taxonomia de documentos es incoherente.\n');
  for (const p of problems) console.error(`  - ${p}`);
  console.error(`\n${problems.length} problema(s). La taxonomia se aplica a mano y se pudre.`);
  process.exit(1);
}

const total = productFiles.length;
console.log(
  `✔ Doc-classifier: ${total} documentos de producto, clase declarada y coherente con el indice.`,
);
console.log('✔ Constituciones marcadas como clase N.');
console.log('✔ Fechas del indice verificadas contra git.');
process.exit(0);
