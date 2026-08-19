const r = JSON.parse(require('fs').readFileSync('reports/cucumber-report.json', 'utf-8'));
const stats = r.stats;
console.log('=== STATS ===');
console.log(JSON.stringify(stats, null, 2));

const pendingSteps = [];
const pendingFeatureNames = [];
const ambiguousSteps = [];
const failDetails = [];

r.features.forEach((f) => {
  f.elements.forEach((e) => {
    const failedSteps = [];
    e.steps.forEach((st) => {
      if (st.result && st.result.status === 'pending') {
        pendingFeatureNames.push(f.name);
        pendingSteps.push({
          feature: f.name,
          scenario: e.name,
          step: st.name || st.keyword,
          line: st.location ? st.location.line : 0,
        });
      }
      if (st.ambiguous) {
        ambiguousSteps.push({
          feature: f.name,
          scenario: e.name,
          step: st.name || st.keyword,
          line: st.location ? st.location.line : 0,
        });
      }
      if (
        st.result &&
        st.result.status === 'failed' &&
        st.keyword !== 'Before' &&
        st.keyword !== 'After'
      ) {
        failedSteps.push({
          name: st.name || st.keyword,
          error: (st.result.error_message || '').split('\n')[0],
        });
      }
    });
    if (failedSteps.length > 0) {
      failDetails.push({ feature: f.name, scenario: e.name, steps: failedSteps });
    }
  });
});

const skippedCount = r.features.reduce(
  (a, f) =>
    a +
    (f.elements || []).filter((e) => e.steps.some((x) => x.result && x.result.status === 'skipped'))
      .length,
  0,
);

console.log('\n=== FAILED SCENARIOS: ' + failDetails.length + ' ===');
const featuresWithFails = new Set(failDetails.map((f) => f.feature));
featuresWithFails.forEach((f) => {
  const scenarios = failDetails.filter((d) => d.feature === f);
  console.log('Feature: ' + f);
  scenarios.forEach((s) => {
    console.log('  FAIL: ' + s.scenario);
    s.steps.forEach((ts) => {
      console.log('    Step: ' + ts.name);
      console.log('    Error: ' + ts.error);
    });
  });
  console.log('');
});

console.log('\n=== PENDING SCENARIOS: ' + pendingSteps.length + ' ===');
pendingSteps.forEach((s) => {
  console.log('  PENDING: ' + s.scenario + ' [' + s.feature + '] line ' + s.line);
});

console.log('\n=== AMBIGUOUS: ' + ambiguousSteps.length + ' ===');
ambiguousSteps.forEach((s) => {
  console.log('  AMBIGUOUS: ' + s.step + ' [' + s.feature + ' ' + s.scenario + '] line ' + s.line);
});

console.log('\n=== SKIPPED SCENARIOS: ' + skippedCount + ' ===');

// Count by feature
const byFeature = {};
failDetails.forEach((f) => {
  byFeature[f.feature] = (byFeature[f.feature] || 0) + 1;
});
Object.keys(byFeature)
  .sort()
  .forEach((f) => {
    console.log('  ' + f + ': ' + byFeature[f] + ' failed');
  });
