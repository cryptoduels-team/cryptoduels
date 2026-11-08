#!/usr/bin/env node

/**
 * redis-keyspace-check — verifica que el keyspace de Redis es un contrato y no una costumbre.
 *
 * La norma vive en `docs/product/REDIS-KEYSPACE.md` (clase N): toda familia de claves tiene
 * fila, con dueño, TTL y clase de durabilidad. Este script comprueba las dos direcciones:
 *
 *   1. Doc -> código. Cada familia declarada tiene que existir como literal en el worker.
 *      Caza filas muertas: la documentación de algo que ya no se escribe.
 *   2. Código -> doc. Cada literal que parece una clave tiene que estar declarado.
 *      Caza familias nuevas que se escapan del namespace sin que nadie lo decida.
 *
 * Qué NO puede ver, y por eso sigue siendo trabajo del revisor:
 *   - Claves armadas con un valor que no sea una constante de texto del módulo, y claves
 *     dentro de scripts Lua (`KEYS[1]`).
 *   - Canales de pub/sub, que no son claves y viven en NON_KEY_NAMESPACES.
 *
 * Uso:  node scripts/check-redis-keyspace.mjs [--list]
 * Salida: 0 si el contrato y el código coinciden, 1 si hay deriva.
 *
 * Las funciones comprobables viven exportadas; el CLI usa el sistema de ficheros real. Los
 * tests (check-redis-keyspace.test.mjs) ejercitan las funciones puras con datos inventados.
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const DOC_PATH = 'docs/product/REDIS-KEYSPACE.md';
const SOURCE_ROOT = 'apps/worker/src';

/**
 * Namespaces que comparten la forma de una clave pero no son claves: canales de pub/sub.
 * No se inventarían en el documento del keyspace porque no se pierden ni tienen TTL.
 */
export const NON_KEY_NAMESPACES = new Set([
  'duel:resolved',
  'duel:force_cancelled',
  'player:connected',
  'matchmaking:paired',
  'worker:broadcast',
]);

/**
 * Normaliza una familia a su raíz comparable.
 *
 * Los placeholders de la documentación (`{addr}`) y las interpolaciones de una plantilla de
 * JavaScript se eliminan, los separadores repetidos se colapsan y el `:` final se recorta.
 *
 *   'cryptoduels:mm:queue:{tierId}:{game}' -> 'cryptoduels:mm:queue'
 *   'fence:'                               -> 'fence'
 */
export function normalizeFamily(value) {
  return value
    .replace(/\$\{[^}]*\}/g, '')
    .replace(/\{[^}]*\}/g, '')
    .replace(/:{2,}/g, ':')
    .replace(/:+$/, '');
}

/**
 * Constantes de texto declaradas en el módulo (`const PREFIX = 'cryptoduels:mm'`).
 *
 * Sin esto, una clave armada como `` `${PREFIX}:player:` `` parecería inexistente: la parte
 * estática antes de la primera interpolación estaría vacía. Resolver las constantes deja el
 * extractor sin lista de excepciones.
 */
export function extractConstants(source) {
  const map = new Map();
  const declaration = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(['"])((?:\\.|(?!\2).)*)\2/g;
  for (const match of source.matchAll(declaration)) map.set(match[1], match[3]);
  return map;
}

/**
 * Extrae candidatas a clave de un fuente JavaScript/TypeScript.
 *
 * Solo considera literales con al menos un `:` y con forma `palabra:...`. De una plantilla
 * con interpolación usa únicamente la parte estática inicial, después de resolver las
 * constantes de texto del módulo, porque lo que sigue al primer `${` desconocido ya depende
 * de un valor en tiempo de ejecución.
 */
export function extractCandidates(source, constants = extractConstants(source)) {
  const out = new Set();
  const literal = /(['"`])((?:\\.|(?!\1).)*)\1/g;
  for (const match of source.matchAll(literal)) {
    const resolved = match[2].replace(
      /\$\{([A-Za-z_$][\w$]*)\}/g,
      (whole, name) => constants.get(name) ?? whole,
    );
    const staticPart = resolved.split('${')[0];
    if (!staticPart.includes(':')) continue;
    const family = normalizeFamily(staticPart);
    if (family.length < 3) continue;
    if (!/^[a-z][a-z0-9_-]*(?::[A-Za-z0-9_.>-]+)*$/.test(family)) continue;
    out.add(family);
  }
  return out;
}

/**
 * Extrae las familias declaradas en el inventario.
 *
 * Una fila del inventario se reconoce por su primera celda: un único token entre backticks
 * que contiene `:`. Las tablas que no inventarían claves (clases de durabilidad, deuda) no
 * cumplen esa forma, así que no hace falta saber dónde empieza y acaba cada sección.
 */
export function parseDocumentedFamilies(markdown) {
  const out = new Set();
  for (const line of markdown.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('|')) continue;
    const firstCell = trimmed.split('|')[1]?.trim() ?? '';
    const code = firstCell.match(/^`([^`]+)`$/);
    if (!code?.[1].includes(':')) continue;
    out.add(normalizeFamily(code[1]));
  }
  return out;
}

/** Compara las dos direcciones y devuelve los problemas encontrados. */
export function compareKeyspaces({ documented, inCode }) {
  const problems = [];
  for (const family of documented) {
    if (inCode.has(family)) continue;
    problems.push(`documentada pero no existe en el código: ${family}`);
  }
  for (const family of inCode) {
    if (!family.startsWith('cryptoduels:')) continue;
    if (documented.has(family)) continue;
    // Un prefijo raíz (`cryptoduels:mm`) queda cubierto por cualquiera de sus familias.
    if ([...documented].some((declared) => declared.startsWith(`${family}:`))) continue;
    problems.push(`en el código pero no declarada en ${DOC_PATH}: ${family}`);
  }
  return problems.sort();
}

/**
 * Recorre el árbol del worker y devuelve el conjunto de familias que construye.
 *
 * Las constantes de texto se recogen de TODO el árbol antes de extraer: una clave armada en
 * un módulo con un `PREFIX` importado de otro no se puede resolver mirando un solo fichero.
 * Ante una colisión de nombres gana el primer fichero en orden alfabético, determinista.
 */
export function collectWorkerFamilies(root = SOURCE_ROOT) {
  const files = walk(root).filter(
    (file) => /\.(ts|mts)$/.test(file) && !/\.(test|property\.test|wire\.test)\.ts$/.test(file),
  );
  const constants = new Map();
  const sources = new Map();
  for (const file of files.sort()) {
    const source = readFileSync(file, 'utf8');
    sources.set(file, source);
    for (const [name, value] of extractConstants(source)) {
      if (!constants.has(name)) constants.set(name, value);
    }
  }
  const families = new Set();
  for (const source of sources.values()) {
    for (const family of extractCandidates(source, constants)) families.add(family);
  }
  return families;
}

function walk(dir) {
  const files = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) files.push(...walk(full));
    else files.push(full);
  }
  return files;
}

function main() {
  const documented = parseDocumentedFamilies(readFileSync(DOC_PATH, 'utf8'));
  const raw = collectWorkerFamilies();
  const inCode = new Set([...raw].filter((f) => !NON_KEY_NAMESPACES.has(f)));

  if (process.argv.includes('--list')) {
    console.log(`documentadas (${documented.size}):`);
    for (const f of [...documented].sort()) console.log(`  ${f}`);
    console.log(`en el código (${inCode.size}):`);
    for (const f of [...inCode].sort()) console.log(`  ${f}`);
    return 0;
  }

  const problems = compareKeyspaces({ documented, inCode });
  if (problems.length === 0) {
    console.log(
      `✔ Keyspace coherente: ${documented.size} familias documentadas y ${inCode.size} en el código.`,
    );
    return 0;
  }
  console.error('Keyspace fuera de contrato:');
  for (const problem of problems) console.error(`  - ${problem}`);
  console.error(`\nCorrige el inventario en ${DOC_PATH} o el namespace en el código.`);
  return 1;
}

if (process.argv[1]?.endsWith('check-redis-keyspace.mjs')) process.exit(main());
