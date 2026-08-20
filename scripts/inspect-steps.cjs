const r = JSON.parse(require('fs').readFileSync('reports/cucumber-report.json', 'utf8'));
const f = r.find((x) => x.name === 'Consulta de saldo');
if (f) {
  const sc = f.elements[2]; // Caché stale scenario
  console.log('Name:', sc.name);
  console.log('Steps:');
  sc.steps.forEach((s, i) => {
    console.log(
      i,
      '- keyword:',
      s.keyword,
      'result:',
      s.result?.status,
      JSON.stringify(s).substring(0, 200),
    );
  });
}
