import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  compareKeyspaces,
  extractCandidates,
  extractConstants,
  normalizeFamily,
  parseDocumentedFamilies,
} from './check-redis-keyspace.mjs';

// Datos inventados: el test ejercita las funciones puras, nunca el árbol real.

describe('normalizeFamily', () => {
  it('quita los placeholders y el separador final', () => {
    assert.equal(normalizeFamily('cryptoduels:mm:queue:{tierId}:{game}'), 'cryptoduels:mm:queue');
    assert.equal(normalizeFamily('fence:'), 'fence');
    assert.equal(normalizeFamily('pending-draw-seed:{duelId}'), 'pending-draw-seed');
  });

  it('colapsa separadores repetidos que dejan los placeholders contiguos', () => {
    assert.equal(normalizeFamily('a:b:{x}:{y}'), 'a:b');
  });
});

describe('extractConstants', () => {
  it('recoge las constantes de texto del módulo', () => {
    const source = 'const PREFIX = \'cryptoduels:mm\';\nconst OTHER = "plain";\n';
    assert.deepEqual(
      [...extractConstants(source)],
      [
        ['PREFIX', 'cryptoduels:mm'],
        ['OTHER', 'plain'],
      ],
    );
  });
});

describe('extractCandidates', () => {
  it('resuelve una constante para no perder la familia que arma', () => {
    const source = [
      "const PREFIX = 'cryptoduels:mm';",
      // biome-ignore lint/suspicious/noTemplateCurlyInString: la plantilla es el dato bajo prueba
      'export const PLAYER_KEY = (address) => `${PREFIX}:player:${address}`;',
    ].join('\n');
    const families = extractCandidates(source, extractConstants(source));
    assert.ok(families.has('cryptoduels:mm:player'));
    assert.ok(families.has('cryptoduels:mm'), 'el prefijo raíz también es una familia');
  });

  it('extrae también nombres de evento de log: por eso el filtro vive en compareKeyspaces', () => {
    const source = "logger.info('bot:recovery:tx_sent', { id: 1 });";
    assert.deepEqual([...extractCandidates(source)], ['bot:recovery:tx_sent']);
  });

  it('ignora una plantilla cuyo primer segmento es dinámico', () => {
    // biome-ignore lint/suspicious/noTemplateCurlyInString: la plantilla es el dato bajo prueba
    const source = 'const key = `${dynamic}:thing:`;';
    assert.deepEqual([...extractCandidates(source)], []);
  });
});

describe('parseDocumentedFamilies', () => {
  it('solo toma filas cuya primera celda es una clave entre backticks', () => {
    const markdown = [
      '| Familia | Tipo |',
      '|---|---|',
      '| `cryptoduels:mm:queue:{tierId}:{game}` | Sorted set |',
      '| **Efímero** | se pierde y no pasa nada |',
      '| D1 | `pending-draw-seed:{duelId}` vive fuera del namespace |',
    ].join('\n');
    assert.deepEqual([...parseDocumentedFamilies(markdown)], ['cryptoduels:mm:queue']);
  });
});

describe('compareKeyspaces', () => {
  it('reporta una familia documentada que ya no existe en el código', () => {
    const problems = compareKeyspaces({
      documented: new Set(['cryptoduels:gone:x']),
      inCode: new Set(['cryptoduels:live:y']),
    });
    assert.deepEqual(problems, [
      'documentada pero no existe en el código: cryptoduels:gone:x',
      'en el código pero no declarada en docs/product/REDIS-KEYSPACE.md: cryptoduels:live:y',
    ]);
  });

  it('acepta un prefijo raíz cubierto por una de sus familias', () => {
    const problems = compareKeyspaces({
      documented: new Set(['cryptoduels:mm:queue']),
      inCode: new Set(['cryptoduels:mm:queue', 'cryptoduels:mm']),
    });
    assert.deepEqual(problems, []);
  });

  it('no vigila las familias antiguas sin prefijo: esa deuda vive en el documento', () => {
    const problems = compareKeyspaces({
      documented: new Set(),
      inCode: new Set(['siwe:nonce', 'ws:dedup', 'bot:recovery:tx_sent']),
    });
    assert.deepEqual(problems, []);
  });

  it('en verde cuando las dos direcciones coinciden', () => {
    const same = new Set(['cryptoduels:activity:recent']);
    assert.deepEqual(compareKeyspaces({ documented: same, inCode: same }), []);
  });
});
