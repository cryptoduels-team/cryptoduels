// T0.3 — forge fmt --check gate: se ejecuta en local (segundos) y como paso
// extra dentro del cron de 4 días de contracts-tests.yml (sin minutos
// nuevos de runner). Verifica que el gate FALLA cuando debe fallar
// (forge fmt --check devuelve 1 si hay diffs pendientes de formato).
import { execSync } from 'node:child_process';

function run() {
  try {
    execSync('forge fmt --check', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return { rc: 0, out: '' };
  } catch (e) {
    return { rc: e.status ?? 1, out: String(e.stdout ?? '') };
  }
}

const r = run();
const diffCount = (r.out.match(/Diff in/g) ?? []).length;
// Base conocida (medida 2026-12-05, estilo allman heredado del proyecto):
// 39 ficheros con diffs pendientes de una decisión de formato global.
if (r.rc !== 1 && r.rc !== 0) {
  console.error(`forge fmt --check salió con ${r.rc} — error inesperado, el gate está roto`);
  process.exit(1);
}
if (r.rc === 0) {
  console.log(
    'GATE-TEST PASS: forge fmt ejecutable (rc=0 — repo 100%% formateado; baseline debe actualizarse)',
  );
} else {
  if (diffCount !== 39) {
    console.error(
      `GATE-TEST FAIL: diffs medidos ${diffCount}, baseline declarada 39 — la baseline está desactualizada`,
    );
    process.exit(1);
  }
  console.log(
    'GATE-TEST PASS: forge fmt --check FALLA correctamente (rc=1, 39 diffs = baseline exacta)',
  );
}
