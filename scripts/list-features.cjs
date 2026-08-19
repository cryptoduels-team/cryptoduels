const fs = require('fs');
const r = JSON.parse(fs.readFileSync('reports/cucumber-report.json', 'utf8'));
const features = r.map((f) => (f.uri || '').replace(/\\/g, '/'));
console.log('Report features: ' + features.length);
features.forEach((f) => console.log(f));
