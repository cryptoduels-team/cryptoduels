import { readFileSync } from 'node:fs';

const r = JSON.parse(readFileSync('reports/cucumber-report.json', 'utf8'));
const f = r.features.find(
  (x) =>
    x.name.toLowerCase().includes('consulta de saldo') || x.name.toLowerCase().includes('saldo'),
);
if (f) {
  const s = f.scenarios.flatMap((x) => x.steps);
  console.log(`${f.name}:`);
  console.log('  Total:', s.length);
  console.log('  Pass:', s.filter((x) => x.result.status === 'passed').length);
  console.log('  Undefined:', s.filter((x) => x.result.status === 'undefined').length);
  console.log('  Ambiguous:', s.filter((x) => x.result.status === 'ambiguous').length);
  f.scenarios.forEach((sc, i) => {
    const amb = sc.steps.filter((x) => x.result.status === 'ambiguous');
    const udef = sc.steps.filter((x) => x.result.status === 'undefined');
    if (amb.length > 0 || udef.length > 0) {
      console.log(`  Sc${i + 1}: ambig=${amb.length}, undefined=${udef.length}`);
      if (udef.length > 0) {
        udef.forEach((us) => {
          console.log(`    UNDEF: ${us.text}`);
        });
      }
    }
  });
}
