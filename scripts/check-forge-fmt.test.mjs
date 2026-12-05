// T0.3 — forge fmt --check gate: se ejecuta en local (segundos) y como paso
// extra dentro del cron de 4 días de contracts-tests.yml (sin minutos
// nuevos de runner). Con el gate en modo ESTRICTO (baseline `[]` eliminada
// al adoptar K&R global, 2026-12-05) la única vía de paso es rc=0: el gate
// en verde en el árbol real ES la prueba de que mide. Las ramas de fallo
// (rc=1 con diffs, ejecución rota) se cubren con fixtures sintéticos en
// check-forge-fmt.branches.test.mjs.
import { execSync } from 'node:child_process';

function run() {
  try {
    execSync('node scripts/check-forge-fmt.mjs', {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return { rc: 0 };
  } catch (e) {
    return { rc: e.status ?? 1 };
  }
}

const r = run();
if (r.rc !== 0) {
  console.error(`GATE-TEST FAIL: el gate dio ${r.rc} en un árbol que debe estar 100% formateado`);
  process.exit(1);
}
console.log('GATE-TEST PASS: forge fmt ejecutable (rc=0 — repo 100% formateado, gate estricto)');
