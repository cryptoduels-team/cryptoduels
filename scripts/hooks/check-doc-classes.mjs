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
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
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

/**
 * Texto de la cabecera: desde el principio hasta el primer encabezado de seccion
 * (`## `), con un tope de 40 lineas por seguridad.
 *
 * La ventana fija de 15 lineas producia falsos fallos: un documento con un
 * preambulo largo (tabla de contenidos, aviso legal) declaraba su clase en la
 * linea 16 y el gate decia que no la declaraba. Un gate que bloquea trabajo
 * legitimo se acaba desactivando, y entonces no protege nada.
 */
function headerText(text) {
  const lines = text.split('\n');
  const limit = Math.min(lines.length, 40);
  for (let i = 0; i < limit; i++) {
    if (/^##\s/.test(lines[i])) return lines.slice(0, i).join('\n');
  }
  return lines.slice(0, limit).join('\n');
}

/** Extrae la clase declarada en la cabecera de un documento. */
function readDeclaredClass(filePath) {
  let text = '';
  try {
    text = readFileSync(filePath, 'utf8');
  } catch {
    // Un fichero ilegible no es "sin clase": es un problema distinto, y
    // reportarlo como si faltara la clase seria un mensaje falso.
    return null;
  }
  const header = headerText(text);
  const match = header.match(/\*\*Clase(?::)?\s+([NFRD])\b/);
  return match ? match[1] : null;
}

/** Extrae la version declarada en la cabecera. */
function readDeclaredVersion(filePath) {
  let text = '';
  try {
    text = readFileSync(filePath, 'utf8');
  } catch {
    return null;
  }
  const header = headerText(text);
  const match = header.match(/Versi[oó]n\s+\*\*([0-9.]+)\*\*/);
  return match ? match[1] : null;
}

/** Normaliza separadores: git usa "/", join() en Windows produce "\". */
const toPosix = (p) => p.split('\\').join('/');

/** Fecha del ultimo commit que toco un fichero, en el repo. */
function lastChangeDate(relPath) {
  let out = '';
  try {
    out = execFileSync('git', ['log', '-1', '--format=%cs', '--', relPath], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    }).trim();
  } catch {
    // Git fallo (no es un repositorio, git no esta instalado, etc). No se
    // inventa una fecha: se propaga el fallo en vez de saltarse la comprobacion.
    return { error: 'git log fallo' };
  }
  return { date: out || null };
}

/**
 * Rutas modificadas o staged ahora mismo (cambian de fecha al commitear).
 *
 * `git status --porcelain` escribe los renombrados como "R  viejo -> nuevo".
 * El path relevante es el NUEVO, asi que se toma la parte tras la flecha.
 */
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
      let path = entry.slice(3).trim();
      // Renombrado: "viejo.md -> nuevo.md". El nombre nuevo es el que importa.
      const arrow = path.indexOf(' -> ');
      if (arrow !== -1) path = path.slice(arrow + 4).trim();
      if (path) out.add(toPosix(path));
    }
  } catch {
    // Mismo criterio que en lastChangeDate: si git falla, el conjunto queda vacio
    // y TODOS los ficheros pareceran no modificados, asi que la fecha se tomaria
    // del ultimo commit en vez del fichero. Eso degrada la comprobacion en
    // silencio. Se propaga el fallo para que el gate lo reporte.
    return { error: 'git status fallo' };
  }
  return { paths: out };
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
// La columna se llama "Ultima verificacion": la fecha en que alguien miro el
// documento y confirmo que lo que dice es verdad.
//
// El date de commit NO sirve como referencia: si editas un documento hoy y lo
// commiteas manana, el commit dira "manana" aunque tu verificacion fue hoy, y
// el gate pediria reescribir la fila al dia siguiente. Por eso la referencia es
// la fecha de MODIFICACION del fichero en disco (mtime), que no cambia al
// commitear. Solo se recurre al commit cuando el fichero no esta modificado
// todavia (por ejemplo tras un checkout limpio).
const pendingResult = pendingChangePaths();
if (pendingResult.error) {
  fail(`${pendingResult.error}. No se puede distinguir un fichero modificado de uno limpio.`);
}
const pending = pendingResult.paths ?? new Set();

/**
 * Dias de tolerancia al comparar la fecha del indice con la del ultimo cambio.
 *
 * El mtime del fichero esta en la zona horaria del equipo y la fecha de commit
 * en la del commit: un documento editado a las 23:00 puede quedar un dia
 * desplazado sin que nada sea falso. Un dia es suficiente.
 */
const DATE_TOLERANCE_DAYS = 1;

/**
 * Diferencia en dias entre dos fechas ISO (b - a). Positiva cuando b es
 * posterior a a.
 */
function daysBetween(a, b) {
  const ms = Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}

/** Fecha de modificacion del fichero en disco (no cambia al commitear). */
function fileModifiedDate(absPath) {
  try {
    const { mtime } = statSync(absPath);
    const d = new Date(mtime);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  } catch {
    return null;
  }
}

for (const line of indexLines) {
  // Cubre TODAS las tablas del indice, no solo producto y constituciones. Una
  // fila de runbook desactualizada es tan mentira como una de producto.
  if (!/^\|\s*\[/.test(line)) continue;
  const cells = line.split('|').map((c) => c.trim());
  const link = cells[1] ?? '';
  const indexedDate = cells[3] ?? '';

  const pathMatch = link.match(/\(([^)]+\.md)\)/);
  if (!pathMatch) continue;

  const relPath = pathMatch[1];
  // Los ADR son clase D: su columna es la fecha de la DECISION, inmutable por
  // definicion, no la del ultimo cambio del fichero. Quedan fuera.
  if (relPath.startsWith('adr/')) continue;
  // Las rutas del indice son relativas a docs/, no a la raiz del repositorio.
  const absPath = join(DOCS_ROOT, relPath);
  if (!existsSync(absPath)) continue;

  const git = lastChangeDate(join('docs', relPath));
  if (git.error) {
    // Fallar en silencio seria el peor resultado: el gate pasaria sin comprobar.
    fail(`${relPath}: ${git.error}. No se puede verificar la fecha.`);
    continue;
  }

  const isPending = pending.has(toPosix(join('docs', relPath)));

  // Un documento sin commit (nuevo, aun sin `git add`) no tiene fecha de git.
  // Antes se saltaba en silencio, que es justo el caso donde una fecha mal
  // puesta es mas probable: nadie la ha revisado nunca. Ahora se usa la fecha de
  // modificacion del fichero, que para un documento nuevo es cuando se creo.
  const gitDate = git.date;
  const lastChange = isPending || !gitDate ? fileModifiedDate(absPath) : gitDate;
  if (!lastChange) {
    fail(`${relPath}: no se pudo determinar la fecha del ultimo cambio.`);
    continue;
  }

  const normalised = normaliseDate(indexedDate);
  // La comparacion es UNIDIRECCIONAL: la fecha del indice no puede ser
  // ANTERIOR al ultimo cambio del documento (eso es un indice desactualizado),
  // pero si puede ser posterior (revisaste mas tarde de lo que se commiteo).
  // La igualdad fallaba en el caso legitimo de "reviso hoy, commiteo manana".
  const lag = daysBetween(normalised, lastChange);
  if (normalised && lag > DATE_TOLERANCE_DAYS) {
    fail(
      `${relPath}: el indice dice "${indexedDate}" pero el documento cambio por ultima vez el ` +
        `${lastChange}. El indice esta ${lag} dias atras.`,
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

// --- 4-bis: el mapa de clases del indice esta completo ---
// El mapa ("| **N — Norma** | ... |") es la tabla que un lector mira primero
// para saber que contrato se aplica. Si un documento no esta en el mapa, el
// lector no lo encuentra aunque su fila individual diga la clase.
const classMapLines = indexLines.filter((l) => /^\| \*\*[NFRD] — /.test(l));
for (const fileName of readdirSync(PRODUCT_DIR).filter((f) => f.endsWith('.md'))) {
  const inMap = classMapLines.some((l) => l.includes(`(product/${fileName})`));
  if (!inMap) {
    fail(
      `product/${fileName}: no aparece en el mapa de clases de docs/README.md. ` +
        `El mapa es donde se busca primero que contrato aplica.`,
    );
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

// --- 6: todo documento del arbol tiene su fila en el indice ---
// Un documento sin fila es un documento que nadie encuentra. El indice es la
// unica puerta de entrada al arbol, asi que la ausencia de una fila es la
// forma mas silenciosa de perder un documento.
//
// El propio indice no se lista a si mismo: es el unico documento exento.
const ALL_DOCS_DIR = DOCS_ROOT;
if (existsSync(ALL_DOCS_DIR)) {
  const walk = (dir, acc = []) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full, acc);
      else if (entry.name.endsWith('.md')) acc.push(full);
    }
    return acc;
  };
  for (const full of walk(ALL_DOCS_DIR)) {
    const relFromDocs = toPosix(full.slice(DOCS_ROOT.length + 1));
    if (relFromDocs === 'README.md') continue;
    if (!indexLines.some((l) => l.includes(`(${relFromDocs})`))) {
      fail(
        `${relFromDocs}: no tiene fila en el indice de docs/README.md. ` +
          `Un documento sin fila es un documento que nadie encuentra.`,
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
console.log('✔ Mapa de clases completo (todos los documentos aparecen en su clase).');
console.log('✔ Constituciones marcadas como clase N.');
console.log('✔ Fechas del indice verificadas en todas las tablas (ADR excluidos).');
console.log('✔ Todo documento del arbol tiene su fila en el indice.');
process.exit(0);
