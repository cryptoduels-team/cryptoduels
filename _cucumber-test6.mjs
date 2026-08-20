import { CucumberExpression, ParameterTypeRegistry } from '@cucumber/cucumber-expressions';

const registry = new ParameterTypeRegistry();

// Simple test: literal bracket in Cucumber Expression
const pattern1 = 'value is \\{\\d+\\}';
try {
  // The step text has literal brackets
  const matchStr1 = 'value is {42}';
  const expr1 = new CucumberExpression(pattern1, registry);
  console.log('Simple pattern match:', expr1.match(matchStr1) ? 'YES' : 'NO');
} catch (e) {
  console.log('Simple error:', e.message);
}

// Even simpler - literal braces with regex inside
const pattern2 = 'value is \\{(d+)\\}';
try {
  const matchStr2 = 'value is {42}';
  const expr2 = new CucumberExpression(pattern2, registry);
  console.log('Paren pattern match:', expr2.match(matchStr2) ? 'YES' : 'NO');
  if (expr2.match(matchStr2)) {
    console.log(
      'Groups:',
      expr2
        .match(matchStr2)
        .groups()
        .map((g) => g.toString()),
    );
  }
} catch (e) {
  console.log('Paren error:', e.message);
}
