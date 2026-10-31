/**
 * StepIndicator tests — accessible <ol> with 2 steps (Approve / Deposit) used
 * as the visual progress for DepositPage. Covers:
 *
 *  - aria-label and ARIA semantics (aria-current="step") for screen readers.
 *  - currentStep=1 → step 1 active (Check icon), step 2 inactive (number "2").
 *  - currentStep=2 → step 1 done (Check), step 2 active (Check).
 *  - Connector line visual state changes between the two values.
 *
 * Pure presentational. No hooks, no state, no external deps.
 */

import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StepIndicator } from '@/wallet/deposit/StepIndicator';

describe('StepIndicator — ARIA semantics', () => {
  it('SI.1 — renders an <ol> with aria-label "Pasos del depósito"', () => {
    render(<StepIndicator currentStep={1} />);
    expect(screen.getByRole('list', { name: 'Pasos del depósito' })).toBeInTheDocument();
  });

  it('SI.2 — currentStep=1: step 1 li has aria-current="step", step 2 does NOT', () => {
    render(<StepIndicator currentStep={1} />);
    // Order in the DOM: step1 li, connector li (aria-hidden), step2 li.
    const list = screen.getByRole('list', { name: 'Pasos del depósito' });
    const items = within(list).getAllByRole('listitem');
    // Filter out the aria-hidden connector — only the visible step items.
    const visible = items.filter((el) => el.getAttribute('aria-hidden') !== 'true');
    expect(visible).toHaveLength(2);
    expect(visible[0]).toHaveAttribute('aria-current', 'step');
    expect(visible[1]).not.toHaveAttribute('aria-current');
  });

  it('SI.3 — currentStep=2: step 2 li has aria-current="step", step 1 does NOT', () => {
    render(<StepIndicator currentStep={2} />);
    const list = screen.getByRole('list', { name: 'Pasos del depósito' });
    const items = within(list).getAllByRole('listitem');
    const visible = items.filter((el) => el.getAttribute('aria-hidden') !== 'true');
    expect(visible[0]).not.toHaveAttribute('aria-current');
    expect(visible[1]).toHaveAttribute('aria-current', 'step');
  });
});

describe('StepIndicator — visual state per step', () => {
  it('SI.4 — currentStep=1: step 1 always renders the Check icon (done by type contract); step 2 shows number "2"', () => {
    // Step 1 has no "pending" branch — type-system guarantees currentStep ∈
    // {1, 2}, so step1Done is always true. The previous defensive ternaries
    // were dead code (removed in this PR — engram pattern).
    render(<StepIndicator currentStep={1} />);
    expect(screen.getByText('2')).toBeInTheDocument();
    expect(screen.getByText('Aprobar')).toBeInTheDocument();
    expect(screen.getByText('Depositar')).toBeInTheDocument();
    expect(screen.queryByText('1')).not.toBeInTheDocument();
  });

  it('SI.5 — currentStep=2: both steps render Check (step 1 done, step 2 active)', () => {
    render(<StepIndicator currentStep={2} />);
    // No numbers visible because step 1 is done (Check) and step 2 is active (Check).
    expect(screen.queryByText('1')).not.toBeInTheDocument();
    expect(screen.queryByText('2')).not.toBeInTheDocument();
    expect(screen.getByText('Aprobar')).toBeInTheDocument();
    expect(screen.getByText('Depositar')).toBeInTheDocument();
  });
});

describe('StepIndicator — connector line', () => {
  it('SI.6 — connector data-state="inactive" when currentStep=1, "active" when currentStep=2', () => {
    // R3 cross-model MEDIUM: query the data-testid hook + data-state attribute
    // instead of fragile DOM-order [aria-hidden="true"] > div selectors.
    // Future refactors that add other aria-hidden wrappers no longer break this.
    const { rerender } = render(<StepIndicator currentStep={1} />);
    expect(screen.getByTestId('step-connector')).toHaveAttribute('data-state', 'inactive');

    rerender(<StepIndicator currentStep={2} />);
    expect(screen.getByTestId('step-connector')).toHaveAttribute('data-state', 'active');
  });
});
