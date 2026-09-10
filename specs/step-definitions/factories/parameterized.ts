/**
 * Parameterized step factories.
 *
 * Provides reusable builders for step definitions that need
 * dynamic regex patterns or type-safe value parsing.
 */

import { Given, Then, When } from '@cucumber/cucumber';

/** Binding result — provides Given/When/Then/And methods. */
interface StepBinding {
  defineGiven: () => void;
  defineWhen: () => void;
  defineThen: () => void;
  defineAnd: () => void;
}

/**
 * Create a step definition with a dynamic regex pattern.
 *
 * Registers exactly ONE step per call. Use only one of the
 * define* methods per regex to avoid duplicate registration.
 */
export function createParamStep(
  regex: RegExp,
  handler: (...args: string[]) => void,
  _category: 'Given' | 'When' | 'Then' | 'And',
): StepBinding {
  let registered = false;

  function onlyOnce() {
    if (registered) {
      throw new Error(
        `createParamStep for "${regex}" already registered — define only one category per regex`,
      );
    }
    registered = true;
  }

  return {
    defineGiven() {
      onlyOnce();
      Given(regex, handler);
    },
    defineWhen() {
      onlyOnce();
      When(regex, handler);
    },
    defineThen() {
      onlyOnce();
      Then(regex, handler);
    },
    defineAnd() {
      onlyOnce();
      Then(regex, handler);
    },
  };
}

/**
 * Create a typed step definition with automatic value parsing.
 *
 * @param regex - The step matching regex
 * @param handler - Handler receiving parsed values
 * @param type - Type of the first capture group
 */
export function createTypedStep(
  regex: RegExp,
  handler: (value: string | bigint) => void,
  type: 'string' | 'bigint' | 'text',
): StepBinding {
  const wrappedHandler = (...args: string[]) => {
    const raw = args[0] ?? '';
    switch (type) {
      case 'bigint': {
        if (!raw) {
          throw new Error(`createTypedStep: expected bigint value, got "${raw}"`);
        }
        const parsed = BigInt(raw);
        handler(parsed);
        break;
      }
      case 'text': {
        handler(raw.trim().replace(/\r\n/g, '\n'));
        break;
      }
      default:
        handler(raw);
    }
  };

  return {
    defineGiven() {
      Given(regex, wrappedHandler);
    },
    defineWhen() {
      When(regex, wrappedHandler);
    },
    defineThen() {
      Then(regex, wrappedHandler);
    },
    defineAnd() {
      Then(regex, wrappedHandler);
    },
  };
}
