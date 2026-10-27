import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { runChecks } from './check-state-machine-skill.mjs';

const SKILL_REL = '.pi/skills/state-machine-patterns/SKILL.md';
const REF_REL = '.pi/skills/state-machine-patterns/references/cryptoduels-machines.md';
const DUEL_REL = 'packages/shared/src/types/duel.ts';
const MACHINE_REL = 'packages/shared/src/types/duel-state-machine.ts';

function fixture(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-skill-'));
  for (const [rel, content] of Object.entries(files)) {
    const p = path.join(root, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, content);
  }
  return root;
}

const names = (checks) => checks.filter((c) => !c.ok).map((c) => c.name);

const REAL_DUEL = `export const DuelStatus = {
  PENDING: 0,
  ACTIVE: 1,
  RESOLVED: 2,
  CANCELLED: 3,
  EXPIRED: 4,
} as const;
`;

const REAL_MACHINE = `export const DUEL_TRANSITIONS: Record<DuelStatus, DuelStatus[]> = {
  0: [1, 3],
  1: [2, 3, 4],
  2: [],
  3: [],
  4: [],
};
`;

test('una skill coherente con el codigo pasa las seis comprobaciones', () => {
  const root = fixture({
    [DUEL_REL]: REAL_DUEL,
    [MACHINE_REL]: REAL_MACHINE,
    [SKILL_REL]: [
      '```typescript',
      'export const DuelStatus = {',
      '  PENDING: 0,',
      '  ACTIVE: 1,',
      '  RESOLVED: 2,',
      '  CANCELLED: 3,',
      '  EXPIRED: 4,',
      '} as const;',
      '```',
      '',
      '  1: [2, 3, 4],       // ACTIVE',
      '',
      'Ruta real: `packages/shared/src/types/duel.ts`',
    ].join('\n'),
    [REF_REL]: '// packages/shared/src/types/duel.ts\n',
  });
  const checks = runChecks(root);
  assert.equal(checks.length, 6);
  assert.deepEqual(names(checks), []);
});

test('si la skill omite EXPIRED del enum y del mapa, falla esas dos comprobaciones', () => {
  const root = fixture({
    [DUEL_REL]: REAL_DUEL,
    [MACHINE_REL]: REAL_MACHINE,
    [SKILL_REL]: [
      'export const DuelStatus = {',
      '  PENDING: 0,',
      '  ACTIVE: 1,',
      '  RESOLVED: 2,',
      '  CANCELLED: 3,',
      '} as const;',
      '  1: [2, 3],',
      '`packages/shared/src/types/duel.ts`',
    ].join('\n'),
    [REF_REL]: '// packages/shared/src/types/duel.ts\n',
  });
  assert.deepEqual(names(runChecks(root)), [
    'la skill documenta EXPIRED',
    'mapa en la skill: ACTIVE incluye 4',
  ]);
});

test('una ruta inexistente declarada como aspiracional no es un defecto', () => {
  const root = fixture({
    [DUEL_REL]: REAL_DUEL,
    [MACHINE_REL]: REAL_MACHINE,
    [SKILL_REL]: [
      '  EXPIRED: 4,',
      '  1: [2, 3, 4],',
      '> Implementación aspiracional en `apps/web/src/wallet/use-wallet-machine.ts` — no existe aún.',
    ].join('\n'),
    [REF_REL]: '// nada\n',
  });
  assert.deepEqual(names(runChecks(root)), []);
});

test('una ruta inexistente sin declarar si es un defecto', () => {
  const root = fixture({
    [DUEL_REL]: REAL_DUEL,
    [MACHINE_REL]: REAL_MACHINE,
    [SKILL_REL]: [
      '  EXPIRED: 4,',
      '  1: [2, 3, 4],',
      'Ver `contracts/src/CryptoDuelsVault.sol`',
    ].join('\n'),
    [REF_REL]: '// packages/shared/src/duel-lifecycle.ts\n',
  });
  assert.deepEqual(names(runChecks(root)), [
    'rutas citadas existen',
    'rutas de comentario en la referencia existen',
  ]);
});

test('si el codigo real cambiara de enum, el check lo detecta (no se fija una copia)', () => {
  const root = fixture({
    [DUEL_REL]: 'export const DuelStatus = { PENDING: 0 } as const;\n',
    [MACHINE_REL]: '  1: [2],\n',
    [SKILL_REL]: ['  EXPIRED: 4,', '  1: [2, 3, 4],', '`x`'].join('\n'),
    [REF_REL]: '// nada\n',
  });
  assert.deepEqual(names(runChecks(root)), [
    'enum real define EXPIRED',
    'mapa real: ACTIVE -> [2,3,4]',
  ]);
});
