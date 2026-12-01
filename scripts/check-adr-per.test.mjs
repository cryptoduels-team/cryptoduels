/**
 * check-adr-per.test.mjs — tests de las funciones puras del gate ADR-PER.
 *
 * Run: node --test scripts/check-adr-per.test.mjs (como check-doc-classes y
 * check-alert-contract: datos inventados, ni disco, ni git, ni red).
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  extractPerSection,
  PER_BULLETS,
  PER_HEADING,
  parseNameStatus,
  parsePorcelainPaths,
  pickAdrTargets,
  validateAdrPer,
} from './check-adr-per.mjs';

/** ADR de mentira con seccion PER completa y contenido posterior. */
function completeAdr() {
  return [
    '# Se retira el proxy transparente',
    '',
    '<resumen de una linea>',
    '',
    '## Contexto',
    '',
    'Presion: el proxy no puede evolucionar.',
    '',
    '## Decision',
    '',
    'Vamos a UUPS.',
    '',
    PER_HEADING,
    '',
    '- **Rutas borradas**: la superficie de upgrade del proxy transparente (upgradeTo).',
    '- **Rutas restringidas**: solo el owner puede autorizar un upgrade UUPS.',
    '- **Residual monitorizado**: avisos en docs/HOOKS-INVENTORY si falla el gate de storage.',
    '- **Invariantes intactas**: la direccion del vault no cambia; la cuenta operadora sigue sellada.',
    '',
    '## Convenciones',
    '',
    'Se sigue la convencion NNNN-slug.',
    '',
  ].join('\n');
}

describe('extractPerSection', () => {
  test('devuelve el cuerpo de la seccion y se detiene en el siguiente ##', () => {
    const section = extractPerSection(completeAdr());
    assert.ok(section.includes('- **Rutas borradas**'));
    assert.ok(!section.includes('## Convenciones'));
    assert.ok(!section.includes('Se sigue la convencion'));
  });

  test('devuelve null si la seccion no existe', () => {
    assert.equal(extractPerSection('# ADR\n\n## Decision\n\nVamos a X.\n'), null);
  });
});

describe('validateAdrPer', () => {
  test('seccion presente y completa → 0 problemas', () => {
    assert.deepEqual(validateAdrPer(completeAdr()), []);
  });

  test('seccion ausente → falla con el nombre del encabezado', () => {
    const problems = validateAdrPer('# ADR\n\n## Decision\n\nVamos a X.\n');
    assert.equal(problems.length, 1);
    assert.match(problems[0], /PER — Path Erasure Rate/);
  });

  test('una vineta vacia → falla nombrando la vineta', () => {
    const text = completeAdr().replace(
      '- **Residual monitorizado**: avisos en docs/HOOKS-INVENTORY si falla el gate de storage.',
      '- **Residual monitorizado**:',
    );
    const problems = validateAdrPer(text);
    assert.equal(problems.length, 1);
    assert.match(problems[0], /Residual monitorizado/);
  });

  test('una vineta con solo <placeholder> → falla', () => {
    const text = completeAdr().replace(
      '- **Invariantes intactas**: la direccion del vault no cambia; la cuenta operadora sigue sellada.',
      '- **Invariantes intactas**: <cuales toca>',
    );
    const problems = validateAdrPer(text);
    assert.equal(problems.length, 1);
    assert.match(problems[0], /Invariantes intactas/);
  });

  test('una vineta ausente → falla', () => {
    const text = completeAdr().replace(
      '- **Rutas restringidas**: solo el owner puede autorizar un upgrade UUPS.\n',
      '',
    );
    const problems = validateAdrPer(text);
    assert.equal(problems.length, 1);
    assert.match(problems[0], /Rutas restringidas/);
  });

  test('contenido posterior a la seccion no se pierde: se valida y el resto queda intacto', () => {
    // El ADR completo (con `## Convenciones` tras el PER) ya se valida: si la
    // extraccion cortara el documento o contara contenido ajeno, fallaria.
    assert.deepEqual(validateAdrPer(completeAdr()), []);
    assert.ok(completeAdr().includes('## Convenciones'));
  });

  test('los cuatro marcadores de PER_BULLETS coinciden con la plantilla', () => {
    assert.deepEqual(PER_BULLETS, [
      '**Rutas borradas**',
      '**Rutas restringidas**',
      '**Residual monitorizado**',
      '**Invariantes intactas**',
    ]);
  });
});

describe('pickAdrTargets', () => {
  test('cero ADRs → lista vacia', () => {
    assert.deepEqual(pickAdrTargets({ changed: [], adrPaths: [], hasHistory: () => true }), []);
  });

  test('ADR A/M en el rango → en targets', () => {
    assert.deepEqual(
      pickAdrTargets({
        changed: [{ status: 'A', path: 'docs/adr/0040-new.md' }],
        adrPaths: ['docs/adr/0008-redis-fail-closed.md'],
        hasHistory: () => true,
      }),
      ['docs/adr/0040-new.md'],
    );
  });

  test('ADR con historial no tocado en el rango → exento', () => {
    assert.deepEqual(
      pickAdrTargets({
        changed: [{ status: 'A', path: 'docs/adr/0040-new.md' }],
        adrPaths: ['docs/adr/0008-redis-fail-closed.md', 'docs/adr/0040-new.md'],
        hasHistory: () => true,
      }),
      ['docs/adr/0040-new.md'],
    );
  });

  test('ADR pendiente de commit (sin historial) → entra en el rango', () => {
    assert.deepEqual(
      pickAdrTargets({
        changed: [],
        adrPaths: ['docs/adr/0008-redis-fail-closed.md', 'docs/adr/0041-pending.md'],
        hasHistory: (p) => p !== 'docs/adr/0041-pending.md',
      }),
      ['docs/adr/0041-pending.md'],
    );
  });

  test('solo A y M cuentan: un ADR renombrado o eliminado no se valida', () => {
    assert.deepEqual(
      pickAdrTargets({
        changed: [
          { status: 'R', path: 'docs/adr/0042-renamed.md' },
          { status: 'D', path: 'docs/adr/0043-gone.md' },
        ],
        adrPaths: [],
        hasHistory: () => true,
      }),
      [],
    );
  });
});

describe('parseNameStatus', () => {
  test('extrae A y M con paths posix y descarta R/D', () => {
    assert.deepEqual(
      parseNameStatus(
        'A\tdocs/adr/0040-new.md\nM\tdocs/adr/0008-redis-fail-closed.md\nD\tdocs/adr/0043-gone.md\n',
      ),
      [
        { status: 'A', path: 'docs/adr/0040-new.md' },
        { status: 'M', path: 'docs/adr/0008-redis-fail-closed.md' },
      ],
    );
  });
});

describe('parsePorcelainPaths', () => {
  test('los paths empiezan en el char 3: no truncar el prefijo docs/', () => {
    // Regresión: un slice(2) cortaba " docs/adr/x.md" a "ads/adr/x.md" y el
    // gate validaba TODO el arbol de .pi/ y docs/ raíz en vez de los ADRs.
    assert.deepEqual(parsePorcelainPaths('?? docs/adr/0040-new.md\0M  odd/tasks/x.md\0'), [
      'docs/adr/0040-new.md',
      'odd/tasks/x.md',
    ]);
  });

  test('registros vacios y basura no entran', () => {
    assert.deepEqual(parsePorcelainPaths('\0\0'), []);
    assert.deepEqual(parsePorcelainPaths('?? \0'), []);
  });
});
