#!/usr/bin/env node
// Gate local de formato Solidity: `forge fmt --check` (Foundry).
// Por qué existe: el proyecto compila Solidity con Hardhat pero el estándar
// de formato de la casa (CI oficial de Foundry, R21) es `forge fmt`. Correr
// en LOCAL (tarda < 5 s — AGENTS.md: los gates de segundos no van a GitHub
// Actions por el free tier). En CI solo vive como paso extra DENTRO del cron
// de 4 días de contracts-tests.yml (coste marginal ~5 s, no un job nuevo).
//
// Estado 2026-12-05 (medición inicial): forge 1.8.3 reporta 39 ficheros con
// diffs — el repo nunca adoptó un formateador Solidity y el estilo actual es
// mayoritariamente Allman (llaves de contrato en línea propia), que la
// configuración por defecto de forge fmt (K&R) rechaza. Esa decisión
// estética pertenece al director: hasta que se decida, este gate corre en
// modo BASELINE (falla si los diffs suben por encima de la baseline medida,
// es decir, bloquea código NUEVO sin formatear; el retrocesos a la par)
// y el gate estricto (`--check` rc=0) queda documentado como el destino.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const BASELINE_FILE = 'scripts/forge-fmt-baseline.json';

function runCheck() {
  const r = spawnSync('forge', ['fmt', '--check'], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });
  const files = [...String(r.stdout ?? '').matchAll(/Diff in (.+?):$/gm)].map((m) =>
    m[1].replaceAll('\\', '/'),
  );
  return { rc: r.status, files };
}

function baselineOk(baseline, files) {
  // Fail-closed: cualquier fichero NUEVO sin formatear bloquea.
  const newFiles = files.filter((f) => !baseline.includes(f));
  if (newFiles.length > 0)
    return {
      ok: false,
      reason: `${newFiles.length} fichero(s) NUEVO(s) sin formato: ${newFiles.slice(0, 5).join(', ')}`,
    };
  return {
    ok: true,
    reason: `dentro de baseline (${files.length}/${baseline.length} — solo ficheros ya medida)`,
  };
}

const { rc, files } = runCheck();
if (rc === null || rc < 0 || rc > 1) {
  console.error('forge fmt --check no se pudo ejecutar (¿forge instalado?) — gate FAIL-CLOSED');
  process.exit(1);
}

// Fail-closed: un rc=1 SIN diffs parseables no es "sin formato" sino una
// ejecución rota (forge crasheado, foundry.toml inválido, binario ausente vía
// cmd.exe — que devuelve status 1 y jamás r.status=null en Windows). Tratarlo
// como OK sería ver en verde exactamente cuando el gate no pudo medir;
// y el ratchet (verdict.ok) borraría la baseline con [].
if (rc === 1 && files.length === 0) {
  console.error(
    'forge fmt --check salió 1 sin diffs parseables — ejecución rota, no un diff real — gate FAIL-CLOSED',
  );
  process.exit(1);
}

if (rc === 0) {
  if (existsSync(BASELINE_FILE)) writeFileSync(BASELINE_FILE, `${JSON.stringify([], null, 2)}\n`);
  console.log('forge fmt --check PASS (0 diffs — repo 100% formateado)');
  process.exit(0);
}

if (!existsSync(BASELINE_FILE)) {
  // Primera medición: genera la baseline y la guarda.
  writeFileSync(BASELINE_FILE, `${JSON.stringify(files, null, 2)}\n`);
  console.log(
    `Primera medición: ${files.length} ficheros con diffs de formato — baseline creada en ${BASELINE_FILE}.`,
  );
  console.log(
    'Los ficheros ANTERIORES quedan grandfathered; el código NUEVO sin formatear fallará a partir de ahora.',
  );
  console.log(
    'Decisión pendiente del director: adoptar el estilo forge fmt globalmente (forge fmt) y borrar la baseline.',
  );
  process.exit(0);
}

const baseline = JSON.parse(readFileSync(BASELINE_FILE, 'utf8'));
const verdict = baselineOk(baseline, files);
if (verdict.ok) {
  // La baseline SHRINKS: si un fichero se formateó, sale de la lista; la
  // baseline se actualiza (diferencial ratchet — mismo patrón que check-comments).
  if (files.length < baseline.length) {
    writeFileSync(BASELINE_FILE, `${JSON.stringify(files, null, 2)}\n`);
    console.log(
      `forge fmt PASS — ratchet: baseline reduce de ${baseline.length} a ${files.length} ficheros`,
    );
  } else {
    console.log(`forge fmt PASS — dentro de baseline (${files.length}/${baseline.length})`);
  }
  process.exit(0);
} else {
  console.error(`forge fmt FAIL — ${verdict.reason}`);
  console.error(
    'API de arreglo: `forge fmt <ficheros>` en local antes del commit (es de segundos).',
  );
  process.exit(1);
}
