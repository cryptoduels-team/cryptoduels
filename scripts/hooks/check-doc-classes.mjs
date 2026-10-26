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
 *   1. Todo documento de docs/product/ declara su clase y su version en la cabecera.
 *   2. La clase de la cabecera coincide con la del indice en docs/README.md.
 *   3. El mapa de clases del indice incluye todos los documentos de producto.
 *   4. Las constituciones de dominio son clase N: son invariantes permanentes, no estado medido.
 *   5. Ningun ADR (clase D) aparece en las tablas de clase N, F o R: son inmutables.
 *   6. La columna "Ultimo cambio" del indice no es anterior al ultimo commit que toco el
 *      documento. La comparacion es UNIDIRECCIONAL: puede ser posterior (revisaste mas tarde
 *      de lo que se commiteo), no anterior (eso seria un indice desactualizado).
 *   7. Todo documento .md del arbol tiene su fila en el indice.
 *
 * La logica comprobable vive en funciones puras exportadas, y este fichero es el CLI que las
 * invoca con el sistema de ficheros real. Los tests (check-doc-classes.test.mjs) ejercitan las
 * funciones puras con datos inventados: ni disco, ni git, ni red.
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
const INDEX_PATH = join(DOCS_ROOT, 'README.md');
const CONSTITUTIONS_DIR = join(DOCS_ROOT, 'constitutions');
const ADR_DIR = join(DOCS_ROOT, 'adr');

/** Clases validas, con la etiqueta que aparece en el indice. */
export const CLASSES = new Set(['N', 'F', 'R', 'D']);

/**
 * Dias de tolerancia al comparar la fecha del indice con la del ultimo commit.
 *
 * Cubre dos cosas reales: la diferencia de zona horaria entre el reloj del equipo y la del
 * commit, y el caso legitimo de "reviso el documento hoy y lo commiteo manana", donde la
 * anotacion es un dia anterior al commit.
 */
export const DATE_TOLERANCE_DAYS = 1;

/**
 * Texto de la cabecera: desde el principio hasta el primer encabezado de seccion
 * (`## `), con un tope de 40 lineas por seguridad.
 *
 * La ventana fija de 15 lineas producia falsos fallos: un documento con un
 * preambulo largo (tabla de contenidos, aviso legal) declaraba su clase en la
 * linea 16 y el gate decia que no la declaraba. Un gate que bloquea trabajo
 * legitimo se acaba desactivando, y entonces no protege nada.
 */
export function headerText(text) {
  const lines = text.split('\n');
  const limit = Math.min(lines.length, 40);
  for (let i = 0; i < limit; i++) {
    if (/^##\s/.test(lines[i])) return lines.slice(0, i).join('\n');
  }
  return lines.slice(0, limit).join('\n');
}

/**
 * Extrae la clase declarada en un texto de cabecera, o null.
 *
 * Captura cualquier letra para que la validacion posterior pueda distinguir
 * "no declara clase" de "declara una clase que no existe": con una regex
 * restringida a NFRD, la rama de clase invalida era inalcanzable.
 */
export function declaredClassOf(text) {
  const match = headerText(text).match(/\*\*Clase(?::)?\s+([A-Za-z])\b/);
  return match ? match[1] : null;
}

/** Extrae la version declarada en un texto de cabecera, o null. */
export function declaredVersionOf(text) {
  const match = headerText(text).match(/Versi[oó]n\s+\*\*([0-9.]+)\*\*/);
  return match ? match[1] : null;
}

/** Normaliza separadores: git usa "/", join() en Windows produce "\". */
export const toPosix = (p) => p.split('\\').join('/');

/**
 * Marcadores deliberados de "no verificado todavia".
 *
 * No son fechas: son la forma explicita de decir que ese documento nunca se ha
 * comprobado. Se cuentan y se informan, pero no bloquean: un runbook sin prueba
 * sigue siendo util aunque su fecha este pendiente.
 */
const UNVERIFIED_MARKERS = new Set(['', '—', '-', '–', 'N/A', 'n/a', 'pendiente']);

/** Normaliza una fecha del indice quitando el marcador "(partial)". */
export function normaliseDate(indexed) {
  if (!indexed) return null;
  return indexed.replace(/\s*\(partial\)$/, '');
}

/**
 * Clasifica la celda de fecha del indice en tres casos.
 *
 *   'unverified' - un marcador deliberado de "sin verificar" (—, N/A, vacio)
 *   'invalid'    - hay algo escrito, pero no es una fecha ISO (un typo)
 *   'date'       - una fecha ISO parseable
 *
 * La distincion es el corazon de la comprobacion: antes, cualquier valor no
 * parseable hacia que `daysBetween` devolviera null y la fila se saltara EN
 * SILENCIO, mientras el gate imprimia que habia verificado todas las filas. Un
 * typo como "2026/10/26" desactivaba la comprobacion de esa fila sin avisar.
 */
export function classifyIndexedDate(indexed) {
  const raw = (indexed ?? '').trim();
  if (UNVERIFIED_MARKERS.has(raw)) return 'unverified';
  // "— (sin prueba)" y variantes: el guion inicial es el marcador, el
  // parentesis solo explica por que. Sin esto, el propio indice del repo hacia
  // fallar el gate con dos filas que son correctas.
  if (/^[—–-]\s*\(/.test(raw)) return 'unverified';
  const normalised = normaliseDate(raw);
  if (!normalised || Number.isNaN(Date.parse(`${normalised}T00:00:00Z`))) return 'invalid';
  return 'date';
}

/**
 * Diferencia en dias entre dos fechas ISO (b - a). Positiva cuando b es posterior a a.
 */
export function daysBetween(a, b) {
  if (!a || !b) return null;
  const ms = Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`);
  if (Number.isNaN(ms)) return null;
  return Math.round(ms / 86_400_000);
}

/* ------------------------------------------------------------------ */
/*  Funciones puras de comprobacion (testeables sin disco ni git)      */
/* ------------------------------------------------------------------ */

/**
 * Comprobacion 1 y 2: cada documento de producto declara clase y version, y su clase
 * coincide con la del indice.
 *
 * @param {{ name: string, text: string }[]} productDocs - nombre y contenido de cada documento
 * @param {string[]} indexLines - lineas del indice
 * @returns {string[]} problemas encontrados
 */
export function checkProductHeaders(productDocs, indexLines) {
  const problems = [];
  for (const { name, text } of productDocs) {
    const declared = declaredClassOf(text);
    if (!declared) {
      problems.push(
        `${name}: no declara su clase en la cabecera. Añade "Clase: N" (o F, R) junto a la version.`,
      );
      continue;
    }
    if (!declaredVersionOf(text)) {
      problems.push(
        `${name}: no declara su version en la cabecera. Una clase sin version no caduca.`,
      );
    }
    if (!CLASSES.has(declared)) {
      problems.push(
        `${name}: clase "${declared}" no es valida. Validas: ${[...CLASSES].join(', ')}.`,
      );
      continue;
    }

    const indexLine = indexLines.find((l) => l.includes(`[product/${name}]`));
    if (!indexLine) {
      problems.push(`${name}: no aparece en el indice de docs/README.md.`);
      continue;
    }
    const cells = indexLine.split('|').map((c) => c.trim());
    const labelled = (cells[2] ?? '').match(/^\*\*([NFRD])\*\*/);
    if (!labelled) {
      problems.push(
        `${name}: la fila del indice no empieza por una clase (**N**, **F**, **R**). ` +
          `Revisala: el contrato de la clase es lo que dice quien lee.`,
      );
      continue;
    }
    if (labelled[1] !== declared) {
      problems.push(
        `${name}: la cabecera dice clase ${declared} pero el indice dice ${labelled[1]}. ` +
          `Uno de los dos esta desactualizado.`,
      );
    }
  }
  return problems;
}

/**
 * Comprobacion 3: el mapa de clases del indice incluye todos los documentos de producto.
 */
export function checkClassMap(productDocNames, indexLines) {
  const problems = [];
  const classMapLines = indexLines.filter((l) => /^\| \*\*[NFRD] — /.test(l));
  for (const name of productDocNames) {
    if (!classMapLines.some((l) => l.includes(`(product/${name})`))) {
      problems.push(
        `product/${name}: no aparece en el mapa de clases de docs/README.md. ` +
          `El mapa es donde se busca primero que contrato aplica.`,
      );
    }
  }
  return problems;
}

/**
 * Comprobacion 4: las constituciones de dominio son clase N.
 */
export function checkConstitutionClasses(constitutionNames, indexLines) {
  const problems = [];
  for (const name of constitutionNames) {
    const line = indexLines.find((l) => l.includes(`[constitutions/${name}]`));
    if (!line) {
      problems.push(`constitutions/${name}: no aparece en el indice de docs/README.md.`);
      continue;
    }
    if (!/\*\*N\*\*/.test(line)) {
      problems.push(
        `constitutions/${name}: debe ser clase N. Las constituciones son invariantes ` +
          `permanentes, no estado medido.`,
      );
    }
  }
  return problems;
}

/**
 * Comprobacion 5: ningun ADR aparece con una clase de norma, ficha o recetario.
 */
export function checkAdrClasses(adrNames, indexLines) {
  const problems = [];
  for (const name of adrNames) {
    const line = indexLines.find((l) => l.includes(`adr/${name}`));
    if (line && /\*\*(N|F|R)\*\*/.test(line)) {
      problems.push(
        `adr/${name}: un ADR es clase D (inmutable). Si aparece con otra clase en el ` +
          `indice, está mal.`,
      );
    }
  }
  return problems;
}

/**
 * Comprobacion 6: la columna "Ultimo cambio" del indice no es anterior al ultimo commit que
 * toco el documento.
 *
 * La comparacion es UNIDIRECCIONAL. Si revisas un documento hoy y lo commiteas manana, tu
 * anotacion es de HOY y el commit sera de manana: el indice no va atras, va un dia por
 * delante del commit, y eso es legitimo. Lo que si es un defecto es un indice que dice una
 * fecha ANTERIOR al cambio del documento, porque entonces afirma que el documento no ha
 * cambiado desde antes de que cambiara.
 *
 * La referencia es SIEMPRE la fecha del commit, nunca la fecha de modificacion del fichero.
 * El mtime no es una fuente fiable: un clone o un cambio de rama lo ponen a "ahora" sin
 * que el contenido haya cambiado, y eso convertia un checkout en un falso positivo.
 *
 * @param {object} opts
 * @param {string[]} opts.indexLines
 * @param {(relPath: string) => { date: string | null, error?: string }} opts.gitDateFor
 * @param {Set<string>} opts.pendingPaths - rutas con cambios sin commitear (relativas al repo)
 * @param {(relPath: string) => string | null} opts.fallbackDateFor - fecha de un fichero sin commit
 */
export function checkIndexDates({ indexLines, gitDateFor, pendingPaths, fallbackDateFor }) {
  const problems = [];
  /** Filas con marcador explicito de "sin verificar". Se informan, no bloquean. */
  const unverified = [];
  for (const line of indexLines) {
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

    const git = gitDateFor(toPosix(join('docs', relPath)));
    if (git.error) {
      // Fallar en silencio seria el peor resultado: el gate pasaria sin comprobar.
      problems.push(`${relPath}: ${git.error}. No se puede verificar la fecha.`);
      continue;
    }

    // Un documento sin commit todavia (nuevo, sin `git add`) no tiene fecha de git.
    // Se usa la fecha de creacion del fichero: es la unica señal disponible y aplica
    // solo a ficheros que aun no existen en el historial.
    const isPending = pendingPaths.has(toPosix(join('docs', relPath)));
    let lastChange = git.date;
    if (!lastChange) {
      if (!isPending) {
        problems.push(
          `${relPath}: no tiene commit y no aparece como modificado. ` +
            `No se puede verificar la fecha.`,
        );
        continue;
      }
      lastChange = fallbackDateFor(toPosix(join('docs', relPath)));
    }
    if (!lastChange) {
      problems.push(`${relPath}: no se pudo determinar la fecha del ultimo cambio.`);
      continue;
    }

    const normalised = normaliseDate(indexedDate);
    const kind = classifyIndexedDate(indexedDate);

    // Una fecha con typo es un defecto: la fila aparenta estar verificada y no
    // lo esta. Antes se saltaba en silencio y el gate proclamaba cobertura total.
    if (kind === 'invalid') {
      problems.push(
        `${relPath}: la fecha del indice "${indexedDate}" no es una fecha ISO valida. ` +
          `Usa AAAA-MM-DD, o "—" si el documento no se ha verificado nunca.`,
      );
      continue;
    }

    // Un marcador deliberado de "sin verificar" no bloquea, pero SI se cuenta:
    // el resumen final no puede decir que verifico todas las filas.
    if (kind === 'unverified') {
      unverified.push(relPath);
      continue;
    }

    const lag = daysBetween(normalised, lastChange);
    if (normalised && lag !== null && lag > DATE_TOLERANCE_DAYS) {
      problems.push(
        `${relPath}: el indice dice "${indexedDate}" pero el documento cambio por ultima vez el ` +
          `${lastChange}. El indice esta ${lag} dias atras.`,
      );
    }
  }
  return { problems, unverified };
}

/**
 * Comprobacion 7: todo documento .md del arbol tiene su fila en el indice.
 *
 * Se busca el path como DESTINO DE UN ENLACE (`](ruta)`), no como cualquier
 * aparicion en la linea: una mencion en prosa o en la columna "Cubre" no
 * cuenta como fila. Con la busqueda por subcadena, un documento citado de
 * pasada en otra fila daba por cubierto sin tener fila propia.
 */
export function checkIndexCoverage(docRelPaths, indexLines) {
  const problems = [];
  for (const rel of docRelPaths) {
    if (rel === 'README.md') continue; // el indice no se lista a si mismo
    const asLinkTarget = indexLines.some((l) => l.includes(`](${rel})`));
    if (!asLinkTarget) {
      problems.push(
        `${rel}: no tiene fila en el indice de docs/README.md. ` +
          `Un documento sin fila es un documento que nadie encuentra.`,
      );
    }
  }
  return problems;
}

/* ------------------------------------------------------------------ */
/*  CLI: acceso real a disco y git                                    */
/* ------------------------------------------------------------------ */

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
 * Rutas modificadas o staged ahora mismo.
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
    // y TODOS los ficheros parecerian no modificados. Se propaga el fallo.
    return { error: 'git status fallo' };
  }
  return { paths: out };
}

/**
 * Fecha de creacion/modificacion de un fichero, en UTC.
 *
 * Se usa UTC y no la hora local porque la comparacion es contra la fecha de
 * commit de git, que esta en UTC. Con la hora local, un fichero escrito a las
 * 23:30 en una zona ahead caia en el dia siguiente y disparaba un falso
 * positivo, o al reves.
 */
function fileModifiedDate(absPath) {
  try {
    const { mtime } = statSync(absPath);
    const d = new Date(mtime);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  } catch {
    return null;
  }
}

/** Recorre un arbol y devuelve las rutas relativas a `docs/`, con separadores posix. */
function walkDocs(dir, base = DOCS_ROOT) {
  const acc = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) acc.push(...walkDocs(full, base));
    else if (entry.name.endsWith('.md')) acc.push(toPosix(full.slice(base.length + 1)));
  }
  return acc;
}

/**
 * Ejecuta el gate. Exportada para que los tests puedan invocarla con un
 * repositorio de mentira.
 */
export function main() {
  const indexText = readFileSync(INDEX_PATH, 'utf8');
  const indexLines = indexText.split('\n');

  const productFiles = readdirSync(PRODUCT_DIR)
    .filter((f) => f.endsWith('.md'))
    .map((f) => join(PRODUCT_DIR, f));

  const productDocs = productFiles.map((filePath) => ({
    name: basename(filePath),
    text: readFileSync(filePath, 'utf8'),
  }));

  const constitutionNames = existsSync(CONSTITUTIONS_DIR)
    ? readdirSync(CONSTITUTIONS_DIR).filter((f) => f.endsWith('.md'))
    : [];
  const adrNames = existsSync(ADR_DIR) ? readdirSync(ADR_DIR).filter((f) => f.endsWith('.md')) : [];

  const pendingResult = pendingChangePaths();

  const dateCheck = checkIndexDates({
    indexLines,
    gitDateFor: lastChangeDate,
    pendingPaths: pendingResult.paths ?? new Set(),
    fallbackDateFor: (rel) => fileModifiedDate(join(REPO_ROOT, rel)),
  });

  const problems = [
    ...checkProductHeaders(productDocs, indexLines),
    ...checkClassMap(
      productDocs.map((d) => d.name),
      indexLines,
    ),
    ...checkConstitutionClasses(constitutionNames, indexLines),
    ...checkAdrClasses(adrNames, indexLines),
    ...(pendingResult.error
      ? [`${pendingResult.error}. No se puede distinguir un fichero modificado de uno limpio.`]
      : []),
    ...dateCheck.problems,
    ...checkIndexCoverage(walkDocs(DOCS_ROOT), indexLines),
  ];

  if (problems.length > 0) {
    console.error('Doc-classifier: la taxonomia de documentos es incoherente.\n');
    for (const p of problems) console.error(`  - ${p}`);
    console.error(`\n${problems.length} problema(s). La taxonomia se aplica a mano y se pudre.`);
    process.exit(1);
  }

  console.log(
    `✔ Doc-classifier: ${productDocs.length} documentos de producto, clase declarada y coherente con el indice.`,
  );
  console.log('✔ Mapa de clases completo (todos los documentos aparecen en su clase).');
  console.log('✔ Constituciones marcadas como clase N.');
  // El resumen no puede afirmar cobertura total si hay filas sin verificar: eso
  // era exactamente el fallo que este gate debia evitar. Se dice cuantas son.
  const unverifiedCount = dateCheck.unverified.length;
  if (unverifiedCount === 0) {
    console.log(
      '✔ Fechas del indice: toda fila .md con fecha comprobada contra su ultimo commit (ADR excluidos).',
    );
  } else {
    console.log(
      `~ Fechas del indice: comprobadas las filas con fecha; ${unverifiedCount} sin verificar ` +
        `marcadas con "—" (no bloquean, pero no se declaran verificadas):`,
    );
    for (const rel of dateCheck.unverified) console.log(`    - ${rel}`);
  }
  console.log('✔ Todo documento .md del arbol tiene su fila en el indice.');
}

// Solo se ejecuta el gate cuando este fichero es el punto de entrada. Sin esta
// comprobacion, importar el modulo desde un test dispara el CLI entero: si el
// repositorio real estaba incoherente, el test abortaba con process.exit(1) y
// no llegaba a ejecutar ni una asercion.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main();
}
