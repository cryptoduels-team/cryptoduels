const fs = require('fs');
const path = require('path');
const reportPath = path.join(__dirname, '..', 'reports', 'cucumber-report.json');

if (!fs.existsSync(reportPath)) {
  console.log('No report file found');
  process.exit(1);
}

const report = JSON.parse(fs.readFileSync(reportPath, 'utf-8'));
const totalFeatures = report.features?.length || 0;
let totalScenarios = 0;
let totalSteps = 0;
let undefinedSteps = 0;
let pendingSteps = 0;
let ambiguousSteps = 0;
let failedSteps = 0;

for (const feat of report.features || []) {
  totalScenarios += (feat.elements || []).length;
  for (const sc of feat.elements || []) {
    totalSteps += (sc.steps || []).length;
    for (const s of sc.steps || []) {
      const status = s.result?.status;
      if (status === 'undefined') undefinedSteps++;
      if (status === 'pending') pendingSteps++;
      if (status === 'ambiguous') ambiguousSteps++;
      if (status === 'failed') failedSteps++;
    }
  }
}

const result = {
  totalFeatures,
  totalScenarios,
  totalSteps,
  undefinedSteps,
  pendingSteps,
  ambiguousSteps,
  failedSteps,
};
console.log(JSON.stringify(result, null, 2));

process.exit(
  undefinedSteps > 0 || pendingSteps > 0 || ambiguousSteps > 0 || failedSteps > 0 ? 1 : 0,
);
