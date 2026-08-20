const {
  CucumberExpressionGenerator,
  CucumberExpression,
  ParameterTypeRegistry,
} = require('@cucumber/cucumber-expressions');
const registry = new ParameterTypeRegistry();

// Test cache pattern with curly braces and quoted regex inside
const cachePattern = 'la cach\\u00e9 Redis almacena { key: "([^"]+)", value: ([d_]+)n }';
try {
  const cacheExpr = new CucumberExpression(cachePattern, registry);
  const testStr = 'la cach\\u00e9 Redis almacena { key: "balance:player-42", value: 42_500_000n }';
  console.log('Test string bytes for cache:', testStr.substring(0, 50));
  const cacheMatch = cacheExpr.match(testStr);
  console.log('Cache match:', cacheMatch ? 'MATCHED' : 'NO MATCH');
  if (cacheMatch) {
    console.log('Groups count:', cacheMatch.groups().length);
    cacheMatch.groups().forEach((g, i) => {
      console.log('Group ' + i + ':', JSON.stringify(g));
    });
  }
} catch (e) {
  console.log('Cache pattern error:', e.message);
  console.log(e.stack.split('\\n').slice(0, 3).join('\\n'));
}
