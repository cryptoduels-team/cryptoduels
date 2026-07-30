/**
 * Parameterized step factories.
 *
 * Provides reusable builders for step definitions that need
 * dynamic regex patterns or type-safe value parsing.
 */

import { Given, When, Then } from '@cucumber/cucumber';

/** Binding result — provides Given/When/Then/And methods. */
interface StepBinding {
  defineGiven: () => void;
  defineWhen: () => void;
  defineThen: () => void;
  defineAnd: () => void;
}

/**
 * Create a step definition with a dynamic regex pattern.
 */
export function createParamStep(
  regex: RegExp,
  handler: (...args: string[]) => void,
): StepBinding {
  return {
    defineGiven() {
      Given(regex, handler);
    },
    defineWhen() {
      When(regex, handler);
    },
    defineThen() {
      Then(regex, handler);
    },
    defineAnd() {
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
  handler: (value: string | number) => void,
  type: 'string' | 'number' | 'text',
): StepBinding {
  const wrappedHandler = (...args: string[]) => {
    const raw = args[0] ?? '';
    switch (type) {
      case 'number': {
        const parsed = parseInt(raw, 10);
        if (Number.isNaN(parsed)) {
          throw new Error(`Expected a number but got "${raw}"`);
        }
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