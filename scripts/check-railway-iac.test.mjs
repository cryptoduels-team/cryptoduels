// T0.1 — keeper como servicio Railway dedicado (R17, ADR-0042):
// · IaC declara DOS servicios (worker + keeper), keeper con Dockerfile.keeper
//   y start con preload OTLP.
// · El keeper NO declara healthcheck (no escucha en ningún puerto) —
//   regla: healthcheck solo para servicios con HTTP; un healthcheck sobre un
//   proceso sin puerto desplegaría un contenedor que Railway nunca daría por
//   sano (timeout falso + redeploy infinito).
// · El IaC NO contiene KEEPER_PRIVATE_KEY en claro (solo preserve()).
// · Fail-closed si el archivo IaC no parsea.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const IAC = '.railway/railway.ts';
const raw = readFileSync(IAC, 'utf8');

test('IaC declara el servicio keeper como recurso del proyecto', () => {
  assert.match(raw, /const keeper = service\("keeper"/);
  assert.match(raw, /resources:\s*\[worker,\s*keeper\]/);
});

test('keeper construye con Dockerfile.keeper (no Railpack)', () => {
  assert.match(raw, /dockerfilePath:\s*'apps\/worker\/Dockerfile\.keeper'/);
  assert.ok(
    readFileSync('apps/worker/Dockerfile.keeper', 'utf8').includes('CMD ['),
    'Dockerfile.keeper debe tener CMD',
  );
});

test('keeper NO declara healthcheck (proceso sin puerto)', () => {
  const keeperBlock = raw.slice(
    raw.indexOf('const keeper ='),
    raw.indexOf('export default defineRailway'),
  );
  assert.ok(
    !/healthcheck/.test(keeperBlock),
    'un healthcheck en el keeper causaría redeploy infinito: el proceso no escucha',
  );
});

test('keeper arranca con preload OTLP (mismo contrato que el worker)', () => {
  const keeperBlock = raw.slice(
    raw.indexOf('const keeper ='),
    raw.indexOf('export default defineRailway'),
  );
  assert.match(
    keeperBlock,
    /node --import \.\/apps\/worker\/dist\/otel-bootstrap\.js apps\/worker\/dist\/keeper-main\.js/,
  );
});

test('la clave del keeper es preserve() — nunca un valor literal en IaC', () => {
  const keeperBlock = raw.slice(
    raw.indexOf('const keeper ='),
    raw.indexOf('export default defineRailway'),
  );
  assert.match(keeperBlock, /KEEPER_PRIVATE_KEY:\s*preserve\(\)/);
  assert.ok(
    !/KEEPER_PRIVATE_KEY:\s*["']0x/i.test(keeperBlock),
    'spb: una clave en claro en IaC es un secreto filtrado',
  );
});

test('el keeper no hereda permisos del operator (least privilege)', () => {
  // keeper-main.ts usa su propia KEY y solo llama expireDuel (permissionless).
  const src = readFileSync('apps/worker/src/keeper-main.ts', 'utf8');
  assert.ok(src.includes('KEEPER_PRIVATE_KEY'), 'keeper debe leer SU propia clave');
  assert.ok(!src.includes('OPERATOR_PRIVATE_KEY'), 'keeper nunca debe usar la clave del operator');
});

test('worker y keeper se separan por config: el worker puede tener la copia interna APAGADA', () => {
  // La justificación de R17: si el keeper corre como servicio, la copia
  // in-worker es redundante y debe poder desactivarse sin borrarla (rollback
  // barato). El flag existe y está documentado en env-schema.
  const schema = readFileSync('apps/worker/src/config/env-schema.ts', 'utf8');
  assert.match(schema, /ORPHAN_KEEPER_ENABLED/);
});
