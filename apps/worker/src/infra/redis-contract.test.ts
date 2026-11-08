import { describe, expect, it } from 'vitest';

import {
  checkRedisContract,
  compareVersions,
  MIN_REDIS_VERSION,
  parseRedisVersion,
} from './redis-contract.js';

// Datos inline: cada caso es la regla que protege, no una variación cosmética.

const INFO_OK = [
  '# Server',
  'redis_version:8.10.2',
  'redis_git_sha1:00000000',
  'os:Linux 6.8.0 x86_64',
  'tcp_port:6379',
].join('\r\n');

describe('parseRedisVersion', () => {
  it('lee la versión de una respuesta INFO real', () => {
    expect(parseRedisVersion(INFO_OK)).toBe('8.10.2');
  });

  it('devuelve null cuando el campo no está, en vez de inventar un valor', () => {
    expect(parseRedisVersion('# Server\r\nos:Linux\r\n')).toBeNull();
  });
});

describe('compareVersions', () => {
  it('compara por segmentos numéricos, no como texto', () => {
    // "8.2.11" < "8.10.0" aunque como cadena sea mayor: el 10 se compararía como '1'.
    expect(compareVersions('8.2.11', '8.10.0')).toBeLessThan(0);
    expect(compareVersions('8.10.0', '8.10.0')).toBe(0);
    expect(compareVersions('9.0.0', '8.10.2')).toBeGreaterThan(0);
  });
});

describe('checkRedisContract', () => {
  it('no reporta nada con la versión y el AOF que el contrato exige', () => {
    expect(checkRedisContract({ infoServer: INFO_OK, appendonly: 'yes' })).toEqual([]);
  });

  it('reporta la instancia real que corrió en producción: 8.2 sin AOF', () => {
    const violations = checkRedisContract({
      infoServer: 'redis_version:8.2.11',
      appendonly: 'no',
    });
    expect(violations.map((violation) => violation.code)).toEqual([
      'version_too_old',
      'aof_disabled',
    ]);
  });

  it('trata una versión ilegible como violación, nunca como aprobado', () => {
    const violations = checkRedisContract({ infoServer: '# vacío', appendonly: 'yes' });
    expect(violations).toHaveLength(1);
    expect(violations[0]?.code).toBe('version_unreadable');
  });

  it('acepta exactamente la versión mínima', () => {
    const violations = checkRedisContract({
      infoServer: `redis_version:${MIN_REDIS_VERSION}`,
      appendonly: 'yes',
    });
    expect(violations).toEqual([]);
  });
});

describe('readRedisContractFacts', () => {
  it('lee el par clave/valor de CONFIG GET en RESp2', async () => {
    const { readRedisContractFacts } = await import('./redis-contract.js');
    const facts = await readRedisContractFacts({
      call: async (command: string) =>
        command === 'INFO' ? 'redis_version:8.10.2' : ['appendonly', 'yes'],
    });
    expect(facts).toEqual({ infoServer: 'redis_version:8.10.2', appendonly: 'yes' });
  });

  it('lee la forma de mapa que devuelve RESP3', async () => {
    const { readRedisContractFacts } = await import('./redis-contract.js');
    const facts = await readRedisContractFacts({
      call: async (command: string) =>
        command === 'INFO' ? 'redis_version:8.10.2' : { appendonly: 'yes' },
    });
    expect(facts.appendonly).toBe('yes');
  });
});
