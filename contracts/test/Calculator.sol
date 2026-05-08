// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/**
 * @title Calculator — fixture for gambit-runner TDD tests
 * @notice Stateless arithmetic contract used to validate the mutation runner.
 *         Three intentionally-mutable surfaces:
 *           1. add(a, b) = a + b   → mutation: a - b
 *           2. isPositive(x) = x > 0 → mutation: x >= 0
 *           3. abs(x) returns -x for negatives → mutation: returns x
 *         Strong tests in Calculator.test.ts must KILL all three.
 *
 *         A 4th mutation will be injected manually in runner.test.ts to
 *         simulate a SURVIVED outcome (test suite is intentionally weakened).
 */
contract Calculator {
    function add(int256 a, int256 b) external pure returns (int256) {
        return a + b;
    }

    function isPositive(int256 x) external pure returns (bool) {
        return x > 0;
    }

    function abs(int256 x) external pure returns (int256) {
        if (x < 0) {
            return -x;
        }
        return x;
    }
}
