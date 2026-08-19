import { readFileSync } from 'node:fs';

const report = JSON.parse(readFileSync('reports/cucumber-report.json', 'utf-8'));
let total = 0;
let undefinedCount = 0;
let pendingCount = 0;
let ambiguousCount = 0;
const undefinedSteps = [];

for (const feat of report.features || []) {
  for (const sc of feat.elements || []) {
    for (const s of sc.steps || []) {
      total++;
      if (s.result?.status === 'undefined') {
        undefinedCount++;
        undefinedSteps.push(s.step?.text || s.step?.name || 'unknown');
      }
      if (s.result?.status === 'pending') pendingCount++;
      if (s.result?.status === 'ambiguous') ambiguousCount++;
    }
  }
}

console.log(`Total steps: ${total}`);
console.log(`Undefined: ${undefinedCount}`);
console.log(`Pending: ${pendingCount}`);
console.log(`Ambiguous: ${ambiguousCount}`);
if (undefinedSteps.length > 0) {
  console.log('\nUndefined step texts:');
  for (const s of undefinedSteps) {
    console.log(`  - ${s}`);
  }
}
