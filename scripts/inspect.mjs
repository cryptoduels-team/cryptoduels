import { readFileSync } from 'node:fs';

const r = JSON.parse(readFileSync('reports/cucumber-report.json', 'utf-8'));
const keys = Object.keys(r);
console.log('Top keys:', keys);
console.log('Has statistics:', !!r.statistics);
console.log('Has statistic:', !!r.statistic);
console.log('Has stats:', !!r.stats);
console.log('Has result:', !!r.result);

if (r.statistics) {
  console.log('statistics:', JSON.stringify(r.statistics, null, 2));
} else if (r.statistic) {
  console.log('statistic:', r.statistic);
} else if (r.stats) {
  console.log('stats:', r.stats);
}
if (r.result) {
  console.log('result:', JSON.stringify(r.result, null, 2));
}
