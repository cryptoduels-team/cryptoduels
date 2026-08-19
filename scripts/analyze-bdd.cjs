const fs = require('fs');
const r = JSON.parse(fs.readFileSync('reports/cucumber-report.json', 'utf8'));
const domains = {};
r.forEach((f) => {
  const uri = (f.uri || '').replace(/\\/g, '/');
  const m = uri.match(/features\/([^/]+)/);
  const domain = m ? m[1].replace('02-duel-lifecycle', 'duel-lifecycle') : 'other';
  if (!domains[domain])
    domains[domain] = {
      scenarios: 0,
      passed: 0,
      undefined: 0,
      failed: 0,
      skipped: 0,
      pending: 0,
      ambiguous: 0,
    };
  f.elements?.forEach((el) => {
    domains[domain].scenarios++;
    el.steps?.forEach((st) => {
      if (!st.hidden) {
        const status = st.result?.status || 'skipped';
        domains[domain][status] = (domains[domain][status] || 0) + 1;
        if (!st.result) domains[domain].ambiguous++;
      }
    });
  });
});
const t = {
  scenarios: 0,
  passed: 0,
  undefined: 0,
  failed: 0,
  skipped: 0,
  pending: 0,
  ambiguous: 0,
};
Object.entries(domains).forEach(([d, s]) => {
  t.scenarios += s.scenarios;
  t.passed += s.passed || 0;
  t.undefined += s.undefined || 0;
  t.failed += s.failed || 0;
  t.skipped += s.skipped || 0;
  t.pending += s.pending || 0;
  t.ambiguous += s.ambiguous || 0;
  console.log(
    d +
      ': ' +
      s.scenarios +
      ' scenarios, passed:' +
      (s.passed || 0) +
      ', undefined:' +
      (s.undefined || 0) +
      ', failed:' +
      (s.failed || 0) +
      ', skipped:' +
      (s.skipped || 0) +
      ', ambiguous:' +
      (s.ambiguous || 0),
  );
});
console.log(
  '\nTotal: ' +
    t.scenarios +
    ' scenarios, passed:' +
    t.passed +
    ', undefined:' +
    t.undefined +
    ', failed:' +
    t.failed +
    ', skipped:' +
    t.skipped +
    ', ambiguous:' +
    t.ambiguous,
);

// Now check the 2 missing files
console.log('\n=== Missing feature files (not in report) ===');
const diskFeatures = [
  'specs/features/authentication/auth-deposit-errors.feature',
  'specs/features/authentication/auth-withdraw-errors.feature',
];
diskFeatures.forEach((f) => {
  const content = fs.readFileSync(f, 'utf8');
  const scenarios = (content.match(/Scenario:/g) || []).length;
  const tags = content.match(/@[a-z0-9_-]+/g) || [];
  console.log(f + ': ' + scenarios + ' scenarios, tags: ' + [...new Set(tags)].join(', '));
});
