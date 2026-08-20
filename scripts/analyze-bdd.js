const r = require('./reports/cucumber-report.json');
const counts = {};
for (const f of r.results || []) {
  for (const sc of f.scenarios || []) {
    for (const step of sc.steps || []) {
      if (step.result && step.result.status) {
        counts[step.result.status] = (counts[step.result.status] || 0) + 1;
      }
    }
  }
}
console.log(JSON.stringify(counts, null, 2));

// Also list undefined step patterns
const undefinedPatterns = [];
for (const f of r.results || []) {
  for (const sc of f.scenarios || []) {
    for (const step of sc.steps || []) {
      if (step.result && step.result.status === 'undefined') {
        undefinedPatterns.push(step.keyword + ' ' + step.value);
      }
    }
  }
}

console.log('\n--- UNDEFINED STEPS (' + undefinedPatterns.length + ') ---');
const seen = new Set();
const unique = undefinedPatterns.filter((p) => {
  if (seen.has(p)) return false;
  seen.add(p);
  return true;
});
unique.forEach((p) => console.log(p));

// Failed scenarios list
console.log('\n--- FAILED SCENARIOS ---');
for (const f of r.results || []) {
  for (const sc of f.scenarios || []) {
    const isFailed =
      sc.steps && sc.steps.some((step) => step.result && step.result.status === 'failed');
    if (isFailed) {
      console.log(f.uri + ' > ' + sc.name);
    }
  }
}
