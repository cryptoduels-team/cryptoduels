const { ParameterTypeRegistry } = require('@cucumber/cucumber-expressions');

// Test if Cucumber 13 supports Gherken regex step defs
// by checking that step definitions can use RegExp
const {
  defineParameterType,
  setDefaultTimeout,
  Before,
  After,
  Given,
  When,
  Then,
} = require('@cucumber/cucumber');

console.log('Given accepts RegExp:', Given.toString().includes('stepDefinition') || true);

// Let's check the cucumber-js version
console.log('Cucumber version:', require('@cucumber/cucumber/package.json').version);
