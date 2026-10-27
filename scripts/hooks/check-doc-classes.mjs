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
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DOCS_ROOT = join(REPO_ROOT, 'docs');
const INDEX_PATH = join(DOCS_ROOT, 'README.md');

/**
 * Clases validas.
 *
 * N/F/R son informacion que se MANTIENE (viva). D/X es informacion que se
 * RETIENE (evidencia, no se actualiza tras completarse): la distincion viene de
 * ISO 9001:2026 cl. 7.5. T es un molde, no un documento sobre el producto.
 */
export const CLASSES = new Map([
  ['N', 'norma'],
  ['F', 'ficha técnica'],
  ['R', 'recetario'],
  ['D', 'decisión (ADR)'],
  ['X', 'registro'],
  ['T', 'plantilla'],
]);

/**
 * Reglas de clase derivada de la ruta, relativas a `docs/`.
 *
 * Donde la ruta determina la clase, la clase ES la ruta: el fichero no lleva
 * cabecera, y moverlo cambia su clase. Esos documentos no pueden quedar
 * desincronizados entre cabecera e indice porque solo hay una fuente.
 *
 * Esta lista es el punto unico de verdad de esa decision: anadir una carpeta
 * uniforme aqui es todo lo que hace falta para que sus ficheros no necesiten
 * cabecera.
 */
export const PATH_CLASS_RULES = [
  { prefix: 'adr/', class: 'D' },
  { prefix: 'constitutions/', class: 'N' },
  { prefix: 'templates/', class: 'T' },
];

/** Clase que impone la ruta, o null si la ruta no la determina. */
export function classFromPath(relFromDocs) {
  const rule = PATH_CLASS_RULES.find((r) => relFromDocs.startsWith(r.prefix));
  return rule ? rule.class : null;
}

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

/** Extrae la clase declarada en un texto de cabecera, o null. */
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
 * Fila del indice que apunta a un documento, en los DOS formatos que existen.
 *
 *   | [product/X.md](product/X.md) | **R** — descripcion | fecha |
 *   | **N** — [constitutions/X.md](constitutions/X.md) | area | fecha |
 *
 * El segundo formato es el de las tablas uniformes (constituciones). Aceptar
 * solo el primero hacia que 17 documentos pareciesen no estar en el indice.
 * Las filas del mapa de clases (`| **N — Norma** | ... |`) quedan excluidas:
 * no son la entrada del documento, son su resumen.
 */
function findIndexRow(indexLines, relFromDocs) {
  const target = `](${relFromDocs})`;
  return (
    indexLines.find((l) => /^\|\s*\[[^\]]*\]\(/.test(l) && l.includes(target)) ??
    indexLines.find(
      (l) => /^\|\s*\*\*[A-Za-z]\*\*\s*—\s*\[[^\]]*\]\(/.test(l) && l.includes(target),
    )
  );
}

/**
 * Etiqueta de clase de una fila del indice: el primer marcador `**X**` de la
 * linea, este donde este (celula 1 o 2 segun el formato de la tabla).
 */
function indexRowClass(indexLine) {
  if (!indexLine) return null;
  const m = indexLine.match(/\*\*([A-Za-z])\*\*/);
  return m ? m[1] : null;
}

/**
 * Comprobacion general de clase: aplica a TODO documento bajo `docs/`, con una
 * sola regla.
 *
 * La clase de un documento sale de dos sitios, y no ambos a la vez sin razon:
 *
 *   - la RUTA, si la carpeta es uniforme (adr/ D, constitutions/ N,
 *     templates/ T). Son 45 ficheros; ninguno lleva cabecera, y ninguno puede
 *     equivocar su cabecera con el indice porque solo hay una fuente.
 *   - la CABECERA, donde la ruta no determina nada (product/, runbooks/,
 *     security/ y la raiz): 28 ficheros, y no es capricho — runbooks/ci-runners
 *     es una norma y runbooks/wsl-setup es un registro retirado.
 *
 * Si una cabecera declara clase dentro de una carpeta de ruta uniforme, las dos
 * fuentes deben coincidir: un ADR que se autoproclame R esta mintiendo o esta
 * en el sitio equivocado.
 *
 * La fila del indice debe llevar la etiqueta de la clase effective, en
 * cualquier formato. Un documento nuevo sin clase y sin regla de ruta falla:
 * ahi es donde nacia el hueco antes de esta comprobacion.
 *
 * @param {{ rel: string, text: string }[]} docs - rutas relativas a docs/ (posix)
 * @param {string[]} indexLines
 * @param {string} exemptRel - la ruta del propio indice, exenta
 */
export function checkDocumentClasses(docs, indexLines, exemptRel = 'README.md') {
  const problems = [];
  for (const { rel, text } of docs) {
    if (rel === exemptRel) continue; // el indice no se clasifica a si mismo

    const declared = declaredClassOf(text);
    const derived = classFromPath(rel);

    if (declared && !CLASSES.has(declared)) {
      problems.push(
        `${rel}: la cabecera declara clase "${declared}", que no existe. ` +
          `Validas: ${[...CLASSES.keys()].join(', ')}.`,
      );
      continue;
    }
    if (declared && derived && declared !== derived) {
      problems.push(
        `${rel}: la cabecera dice clase ${declared} pero su ruta impone ${derived} ` +
          `(${PATH_CLASS_RULES.find((r) => rel.startsWith(r.prefix)).class}). ` +
          `O esta en la carpeta equivocada, o la regla de la ruta se quedo vieja.`,
      );
      continue;
    }
    const effective = derived ?? declared;
    if (!effective) {
      problems.push(
        `${rel}: no declara clase en la cabecera y su carpeta no impone ninguna. ` +
          `Añade "Clase: N" (o F, R, X, T) junto al titulo, o explica en ` +
          `PATH_CLASS_RULES por que la ruta deberia determinarla.`,
      );
      continue;
    }

    const row = findIndexRow(indexLines, rel);
    if (!row) {
      problems.push(`${rel}: no tiene fila en el indice de docs/README.md.`);
      continue;
    }
    const labelled = indexRowClass(row);
    if (!labelled) {
      problems.push(
        `${rel}: su fila del indice no lleva etiqueta de clase. El contrato de la ` +
          `clase es lo que dice quien lee: va en el mapa, no solo en el fichero.`,
      );
      continue;
    }
    if (labelled !== effective) {
      problems.push(
        `${rel}: la clase efectiva es ${effective} pero el indice dice ${labelled}. ` +
          `Uno de los dos esta desactualizado.`,
      );
    }
  }
  return problems;
}

/**
 * Donde se exige version declarada, por prefijo relativo a `docs/`.
 *
 * La version tiene una funcion concreta: decir si lo que lees es la ULTIMA
 * revision de una norma, que es lo que un lector necesita para decidir si una
 * frase sigue vigente. En el nucleo normativo del producto (product/) eso es
 * decisivo y los ficheros ya la llevan.
 *
 * En el resto del arbol la actualidad la garantiza otra mecanica: la columna
 * «Ultimo cambio» del indice, que este mismo gate comprueba contra el ultimo
 * commit. Anadir `Versión 1.0` a 45 ficheros seria crear un segundo mecanismo
 * de actualidad que nunca se actualiza — justo el tipo de campo que esta
 * taxonomia evita. Ampliar esta lista es una linea, no un refactor.
 */
export const VERSION_REQUIRED_PREFIXES = ['product/'];

/**
 * La version solo se exige a los documentos MANTENIDOS (N, F, R) dentro del
 * alcance declarado arriba.
 *
 * Un D o un X es inmutable por contrato: no tiene version porque no se edita.
 * Una plantilla tampoco: su ciclo de vida es el de los documentos que genera.
 */
/**
 * La version solo se exige a los documentos MANTENIDOS (N, F, R) dentro del
 * alcance declarado en VERSION_REQUIRED_PREFIXES.
 *
 * Un D o un X es inmutable por contrato: no tiene version porque no se edita.
 * Una plantilla tampoco: su ciclo de vida es el de los documentos que genera.
 *
 * No hay exencion para el indice: el prefijo exigido es `product/`, y el indice
 * no esta ahi. Anadir un `exemptRel` seria una segunda rama que no puede fallar,
 * y un test que la cubriese seria decoracion.
 */
export function checkMaintainedVersions(docs) {
  const MAINTAINED = new Set(['N', 'F', 'R']);
  const problems = [];
  for (const { rel, text } of docs) {
    if (!VERSION_REQUIRED_PREFIXES.some((p) => rel.startsWith(p))) continue;
    const cls = classFromPath(rel) ?? declaredClassOf(text);
    if (!cls || !MAINTAINED.has(cls)) continue;
    if (!declaredVersionOf(text)) {
      problems.push(
        `${rel}: es clase ${cls} (documento mantenido) y no declara version. ` +
          `Sin version no se puede saber si lo que dice es la ultima revision.`,
      );
    }
  }
  return problems;
}

/**
 * Las constituciones son clase N: son invariantes permanentes, no estado medido.
 *
 * Esta regla vive en el indice, no en la cabecera, porque la constitucion no
 * lleva cabecera de clase: su ruta la impone. Se conserva explicitamente porque
 * su contrato es de producto, no de formato: si alguien mueve una constitucion
 * de carpeta o la reetiqueta, esto debe gritar.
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
 * El mapa de clases del indice incluye todos los documentos de producto.
 */
export function checkClassMap(productDocNames, indexLines) {
  const problems = [];
  const classMapLines = indexLines.filter((l) => /^\| \*\*[NFRDXT] — /.test(l));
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
 * Extrae las entradas reales del indice: ruta del documento y fecha anotada.
 *
 * El arbol usa DOS formatos de fila, y ambos son entradas legittimas:
 *
 *   A  | [product/X.md](product/X.md)    | **R** — descripcion | 2026-10-26 |
 *   B  | **N** — [constitutions/Y.md](…) | contracts/vault     | 2026-10-22 |
 *
 * En los dos la fecha esta en la celda 3 y el enlace esta en la celda 1. Esa
 * coincidencia es lo que distingue una fila de indice de una fila del mapa de
 * clases (`| **N — Norma** | [X](product/X.md) |`), que lleva el enlace en la
 * celda 2 y no es la entrada de ningun documento.
 *
 * Leer solo el formato A era el defecto: las 17 filas de constitucion (formato B)
 * se saltaban EN SILENCIO la comprobacion de fechas, y el resumen afirmaba que
 * todas las filas con fecha habian sido comprobadas.
 */
export function parseIndexRows(indexLines) {
  const rows = [];
  for (const line of indexLines) {
    if (!line.startsWith('|')) continue;
    const cells = line.split('|').map((c) => c.trim());
    const pathMatch = (cells[1] ?? '').match(/\(([^)]+\.md)\)/);
    if (!pathMatch) continue;
    rows.push({ rel: pathMatch[1], date: cells[3] ?? '', line });
  }
  return rows;
}

/**
 * La comprobacion central: la columna «Ultimo cambio» del indice no es anterior
 * al ultimo commit que toco el documento, en TODAS las tablas y en AMBOS formatos
 * de fila.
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
  for (const { rel: relPath, date: indexedDate } of parseIndexRows(indexLines)) {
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
 * Rutas pendientes de commit a partir de la salida de `git status --porcelain -z`.
 *
 * Con `-z` cada registro termina en NUL y NO existe la forma legible por humanos
 * `viejo -> nuevo`: un renombrado (estado R) o una copia (estado C) emiten DOS
 * registros — el primero con `XY <nuevo>` y el segundo con el path original, **sin
 * prefijo de estado**. Medido contra git real:
 *
 *   R  z.md\0a.md\0
 *
 * El parseo anterior aplicaba `slice(3)` a cada registro, así que del viejo
 * `a.md` sacaba `d` y lo metía en el conjunto: `parse(['R  z.md','a.md',''])`
 * daba `{z.md, d}`. Y la rama que buscaba `' -> '` era codigo muerto con `-z`
 * (solo aplica al formato sin `-z`).
 *
 * Hoy esa basura no altera ninguna decision: el conjunto solo se consulta contra
 * rutas `docs/...`, y ninguna ruta truncada puede empezar por `docs/`. Se corrige
 * igual: por correccion, y porque la decision dependia del ORDEN en que git emite
 * los dos registros, que es un detalle no documentado del formato.
 *
 * El path que importa es el NUEVO: es el que existe en el arbol y el que busca el
 * indice. El original se consume y se descarta.
 *
 * No se recorta la ruta: en `-z` todo lo que sigue al primer espacio despues de XY
 * es el path, incluidos espacios al principio o al final (validos en git; un
 * `trim()` los destruiria).
 */
export function parsePendingPaths(raw) {
  const out = new Set();
  const records = raw.split('\0');
  for (let i = 0; i < records.length; i++) {
    const entry = records[i];
    // Un registro de estado tiene la forma XY<espacio><ruta>.
    if (entry.length < 4 || entry[2] !== ' ') continue;
    const statusCode = entry[0];
    const path = entry.slice(3);
    if (statusCode === 'R' || statusCode === 'C') {
      i++; // el registro siguiente es el path original emparejado: no es una ruta
    }
    if (path) out.add(toPosix(path));
  }
  return out;
}

/**
 * Rutas modificadas o staged ahora mismo.
 */
function pendingChangePaths() {
  let raw = '';
  try {
    raw = execFileSync('git', ['status', '--porcelain', '--untracked-files=no', '-z'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    });
  } catch {
    // Mismo criterio que en lastChangeDate: si git falla, el conjunto queda vacio
    // y TODOS los ficheros parecerian no modificados. Se propaga el fallo.
    return { error: 'git status fallo' };
  }
  return { paths: parsePendingPaths(raw) };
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

  // Alcance: TODO el arbol de docs/, no solo producto. Aqui es donde la
  // taxonomia deja de ser una nota sobre una carpeta y pasa a ser una regla.
  const docRels = walkDocs(DOCS_ROOT);
  const docs = [];
  const readProblems = [];
  for (const rel of docRels) {
    try {
      docs.push({ rel, text: readFileSync(join(DOCS_ROOT, rel), 'utf8') });
    } catch {
      // Un fichero ilegible no es "sin clase": es un problema distinto, y
      // reportarlo como si faltara la clase seria un mensaje falso.
      readProblems.push(`${rel}: no se pudo leer.`);
    }
  }

  const relOf = (prefix) => docRels.filter((r) => r.startsWith(prefix)).map((r) => basename(r));
  const productNames = relOf('product/');
  const constitutionNames = relOf('constitutions/');

  const pendingResult = pendingChangePaths();

  const dateCheck = checkIndexDates({
    indexLines,
    gitDateFor: lastChangeDate,
    pendingPaths: pendingResult.paths ?? new Set(),
    fallbackDateFor: (rel) => fileModifiedDate(join(REPO_ROOT, rel)),
  });

  const problems = [
    ...readProblems,
    ...checkDocumentClasses(docs, indexLines),
    ...checkMaintainedVersions(docs),
    ...checkClassMap(productNames, indexLines),
    ...checkConstitutionClasses(constitutionNames, indexLines),
    ...(pendingResult.error
      ? [`${pendingResult.error}. No se puede distinguir un fichero modificado de uno limpio.`]
      : []),
    ...dateCheck.problems,
    ...checkIndexCoverage(docRels, indexLines),
  ];

  if (problems.length > 0) {
    console.error('Doc-classifier: la taxonomia de documentos es incoherente.\n');
    for (const p of problems) console.error(`  - ${p}`);
    console.error(`\n${problems.length} problema(s). La taxonomia se aplica a mano y se pudre.`);
    process.exit(1);
  }

  // Totales reales del arbol, no de una carpeta: el resumen debe decir lo que
  // se compruebo, y cuantas veces.
  const derived = docRels.filter((r) => r !== 'README.md' && classFromPath(r) !== null).length;
  const declared = docRels.filter(
    (r) =>
      r !== 'README.md' &&
      classFromPath(r) === null &&
      declaredClassOf(docs.find((d) => d.rel === r)?.text ?? ''),
  ).length;

  console.log(
    `✔ Doc-classifier: ${docRels.length - 1} documentos clasificados ` +
      `(${derived} por su ruta, ${declared} en su cabecera) y coherentes con el indice.`,
  );
  console.log('✔ Mapa de clases completo (todos los documentos de producto aparecen en su clase).');
  console.log('✔ Constituciones marcadas como clase N.');
  const versionScope = VERSION_REQUIRED_PREFIXES.join(', ') || 'ningun prefijo';
  console.log(
    `✔ Version declarada donde corresponde (${versionScope}); el resto del arbol se mantiene\n` +
      `  vigente por la fecha del indice, que es la que comprueba una maquina.`,
  );
  // El resumen no puede afirmar cobertura total si hay filas sin verificar: eso
  // era exactamente el fallo que este gate debia evitar. Se dice cuantas son.
  const unverifiedCount = dateCheck.unverified.length;
  if (unverifiedCount === 0) {
    console.log(
      '✔ Fechas del indice: toda fila .md con fecha comprobada contra su ultimo commit ' +
        '(ADR excluidos: su columna es la fecha de la DECISION, no del cambio).',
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
