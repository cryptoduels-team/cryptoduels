// Comprueba que las citas de codigo de la skill state-machine-patterns coincidan con la realidad
// medida. Nace roja: la skill documenta 4 estados on-chain y cita ficheros que no existen.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// Raiz por defecto: la del repositorio desde el que se ejecuta, nunca una letra de disco fija.
const DEFAULT_ROOT = process.cwd();

const SKILL_REL = '.pi/skills/state-machine-patterns/SKILL.md';
const REF_REL = '.pi/skills/state-machine-patterns/references/cryptoduels-machines.md';
const DUEL_REL = 'packages/shared/src/types/duel.ts';
const MACHINE_REL = 'packages/shared/src/types/duel-state-machine.ts';

// Una ruta declarada como no existente no es un defecto: es informacion honesta.
// El marker debe estar en la misma linea o en la anterior; si no, el check volveria a mentir.
const ASPIRATIONAL = /aspiracional|no existe a[uú]n|modelo de diseno|NO EXISTE|no implementado/i;

function read(root, p) {
  try {
    return fs.readFileSync(path.join(root, p), 'utf8');
  } catch {
    return null;
  }
}

// De las rutas que no existen, devuelve las que NO estan declaradas como tales.
export function undeclaredMissing(text, candidates) {
  const lines = (text || '').split('\n');
  const bad = [];
  for (const candidate of candidates) {
    const occurrences = [];
    lines.forEach((line, i) => {
      if (line.includes(candidate)) occurrences.push(i);
    });
    const anyUndeclared = occurrences.some(
      (i) => !ASPIRATIONAL.test(lines[i] + (i > 0 ? lines[i - 1] : '')),
    );
    if (anyUndeclared) bad.push(candidate);
  }
  return bad;
}

export function runChecks(root = DEFAULT_ROOT) {
  const skill = read(root, SKILL_REL);
  const ref = read(root, REF_REL);
  const duelTs = read(root, DUEL_REL);
  const machineTs = read(root, MACHINE_REL);

  const checks = [];
  const check = (name, ok, detail) => checks.push({ name, ok, detail });

  // 1. El enum documentado debe tener los mismos miembros que el enum real.
  const realStates = duelTs
    ? Object.fromEntries(
        [...duelTs.matchAll(/^\s{2}([A-Z_]+):\s*(\d+)/gm)].map((m) => [m[1], Number(m[2])]),
      )
    : {};
  const documented = skill
    ? Object.fromEntries(
        [...skill.matchAll(/^\s{2}([A-Z_]+):\s*(\d+),\s*$/gm)].map((m) => [m[1], Number(m[2])]),
      )
    : {};
  check('enum real define EXPIRED', 'EXPIRED' in realStates, JSON.stringify(realStates));
  check('la skill documenta EXPIRED', 'EXPIRED' in documented, JSON.stringify(documented));

  // 2. ACTIVE debe listar EXPIRED como destino, igual que el mapa real.
  const realActive = machineTs?.match(/1:\s*\[([0-9,\s]+)\]/);
  check(
    'mapa real: ACTIVE -> [2,3,4]',
    !!realActive && realActive[1].replace(/\s/g, '') === '2,3,4',
    realActive ? realActive[1].trim() : 'no encontrado',
  );
  const skillActive = skill?.match(/1:\s*\[([0-9,\s]+)\]/);
  check(
    'mapa en la skill: ACTIVE incluye 4',
    !!skillActive && skillActive[1].includes('4'),
    skillActive ? skillActive[1].trim() : 'no encontrado',
  );

  // 3. Ninguna ruta citada en la skill puede apuntar a un fichero que no exista sin decirlo.
  const skillCited = [
    ...new Set(
      [
        ...(skill || '').matchAll(
          /`((?:packages|apps|contracts|scripts|subgraph)\/[^`]+?\.(?:ts|tsx|sol|js|mjs|json))`/g,
        ),
      ].map((m) => m[1]),
    ),
  ];
  const skillUndeclared = undeclaredMissing(
    skill,
    skillCited.filter((c) => read(root, c) === null),
  );
  check(
    'rutas citadas existen',
    skillUndeclared.length === 0,
    skillUndeclared.join(', ') || 'todas presentes o declaradas',
  );

  // 4. La referencia no puede presentar como implementado un fichero que no existe.
  const refCited = [
    ...new Set(
      [...(ref || '').matchAll(/\/\/\s*((?:packages|apps|contracts|scripts)\/[^\s]+\.ts)/g)].map(
        (m) => m[1],
      ),
    ),
  ];
  const refUndeclared = undeclaredMissing(
    ref,
    refCited.filter((c) => read(root, c) === null),
  );
  check(
    'rutas de comentario en la referencia existen',
    refUndeclared.length === 0,
    refUndeclared.join(', ') || 'todas presentes o declaradas',
  );

  return checks;
}

export function main(root = DEFAULT_ROOT) {
  const checks = runChecks(root);
  for (const c of checks) {
    console.log(`${c.ok ? 'PASS' : 'FAIL'} ${c.name} :: ${c.detail}`);
  }
  const failed = checks.filter((c) => !c.ok).length;
  console.log('---');
  if (failed === 0) {
    console.log(
      `Skill state-machine-patterns coherente con el codigo: ${checks.length}/${checks.length} comprobaciones.`,
    );
    return 0;
  }
  console.log(
    `${failed}/${checks.length} comprobaciones fallan: la skill describe un dominio que ya no es el codigo.`,
  );
  return 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.exit(main(process.argv[2]));
}
