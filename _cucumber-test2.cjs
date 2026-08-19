const { CucumberExpression } = require('@cucumber/cucumber-expressions');
const { ParameterTypeRegistry } = require('@cucumber/cucumber-expressions');

// Test 1: Cucumber Expression with escaped curly braces
const registry = new ParameterTypeRegistry();

// Pattern: "la caché Redis almacena \{ key: "([^"]+)", value: (.+)n \}"
const pattern1 = 'la cach\\u00e9 Redis almacena \\{ key: "([^"]+)", value: (.+)n \\}';
try {
  const expr1 = new CucumberExpression(pattern1, registry);
  // The match string also has literal curly braces
  const matchStr =
    'la cach\\u00e9 Redis almacena \\{ key: "balance:player-42", value: 42_500_000n \\}';
  console.log('Pattern1 match:', expr1.match(matchStr) ? 'YES' : 'NO');
} catch (e) {
  console.log('Pattern1 error:', e.message);
}
