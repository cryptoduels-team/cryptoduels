#!/usr/bin/env node
// Gate local de formato Solidity: `forge fmt --check` (Foundry).
//
// Por qué existe: el proyecto compila Solidity con Hardhat pero el estándar
// de formato de la casa (CI oficial de Foundry, R21) es `forge fmt`. Correr
// en LOCAL (tarda < 5 s — AGENTS.md: los gates de segundos no van a GitHub
// Actions por el free tier). En CI solo vive como paso extra DENTRO del cron
// de 4 días de contracts-tests.yml (coste marginal ~5 s, no un job nuevo).
//
// Estado: el director adoptó K&R global (2026-12-05); el repo está al 100%
// formateado y la baseline ratchet se eliminó (era andamiaje del período de
// adopción). Semántica actual: ESTRICTO — cualquier diff de formato bloquea.
//
// Fail-closed siempre: una ejecución rota jamás pasa como verde.
import { spawnSync } from 'node:child_process';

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

const { rc, files } = runCheck();
if (rc === null || rc < 0 || rc > 1) {
  console.error('forge fmt --check no se pudo ejecutar (¿forge instalado?) — gate FAIL-CLOSED');
  process.exit(1);
}

// Fail-closed: un rc=1 SIN diffs parseables no es "sin formato" sino una
// ejecución rota (forge crasheado, foundry.toml inválido, binario ausente vía
// cmd.exe — que devuelve status 1 y jamás r.status=null en Windows). Pasarlo
// como OK sería ver en verde exactamente cuando el gate no pudo medir.
if (rc === 1 && files.length === 0) {
  console.error(
    'forge fmt --check salió 1 sin diffs parseables — ejecución rota, no un diff real — gate FAIL-CLOSED',
  );
  process.exit(1);
}

if (rc === 0) {
  console.log('forge fmt --check PASS (0 diffs — repo 100% formateado)');
  process.exit(0);
}

console.error(
  `forge fmt FAIL — ${files.length} fichero(s) sin formato: ${files.slice(0, 5).join(', ')}`,
);
console.error('API de arreglo: `forge fmt` en local antes del commit (es de segundos).');
process.exit(1);
