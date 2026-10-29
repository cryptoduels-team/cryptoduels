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

  it('SI.2 — currentStep=1: step 1 li is active (aria-current="step"), others are not', () => {
    // 3 visible steps (connectors are aria-hidden) at any currentStep value.
    render(<StepIndicator currentStep={1} />);
    const list = screen.getByRole('list', { name: 'Pasos del depósito' });
    const items = within(list).getAllByRole('listitem');
    const visible = items.filter((el) => el.getAttribute('aria-hidden') !== 'true');
    expect(visible).toHaveLength(3);
    expect(visible[0]).toHaveAttribute('aria-current', 'step');
    expect(visible[1]).not.toHaveAttribute('aria-current');
    expect(visible[2]).not.toHaveAttribute('aria-current');
  });

  it('SI.3 — currentStep=2: step 2 li has aria-current="step", step 1 does NOT', () => {
    render(<StepIndicator currentStep={2} />);
    const list = screen.getByRole('list', { name: 'Pasos del depósito' });
    const items = within(list).getAllByRole('listitem');
    const visible = items.filter((el) => el.getAttribute('aria-hidden') !== 'true');
    expect(visible[0]).not.toHaveAttribute('aria-current');
    expect(visible[1]).toHaveAttribute('aria-current', 'step');
    expect(visible[2]).not.toHaveAttribute('aria-current');
  });
});

describe('StepIndicator — visual state per step', () => {
  it('SI.4 — currentStep=1: step 1 always renders the Check icon (done by type contract); step 2 shows number "2"', () => {
    // Step 1 has no "pending" branch — type-system guarantees currentStep ∈
    // {1, 2, 3}, so step1Done is always true. The previous defensive ternaries
    // were dead code (removed in this PR — engram pattern).
    render(<StepIndicator currentStep={1} />);
    expect(screen.getByText('2')).toBeInTheDocument();
    expect(screen.getByText('Aprobar')).toBeInTheDocument();
    expect(screen.getByText('Depositar')).toBeInTheDocument();
    expect(screen.queryByText('1')).not.toBeInTheDocument();
  });

  it('SI.5 — currentStep=2: steps 1 and 2 render Check, step 3 shows number "3"', () => {
    render(<StepIndicator currentStep={2} />);
    expect(screen.queryByText('1')).not.toBeInTheDocument();
    expect(screen.queryByText('2')).not.toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('Aprobar')).toBeInTheDocument();
    expect(screen.getByText('Depositar')).toBeInTheDocument();
  });

  it('SI.5b — currentStep=3: all steps render Check, shows "Acreditado"', () => {
    render(<StepIndicator currentStep={3} />);
    expect(screen.queryByText('1')).not.toBeInTheDocument();
    expect(screen.queryByText('2')).not.toBeInTheDocument();
    expect(screen.queryByText('3')).not.toBeInTheDocument();
    expect(screen.getByText('Aprobar')).toBeInTheDocument();
    expect(screen.getByText('Depositar')).toBeInTheDocument();
    expect(screen.getByText('Acreditado')).toBeInTheDocument();
  });
});

describe('StepIndicator — connector lines', () => {
  it('SI.6 — connector-1 data-state="inactive" when currentStep=1, "active" when currentStep=2 or 3', () => {
    // R3 cross-model MEDIUM: query the data-testid hook + data-state attribute
    // instead of fragile DOM-order [aria-hidden="true"] > div selectors.
    // Future refactors that add other aria-hidden wrappers no longer break this.
    const { rerender } = render(<StepIndicator currentStep={1} />);
    expect(screen.getByTestId('step-connector-1')).toHaveAttribute('data-state', 'inactive');

    rerender(<StepIndicator currentStep={2} />);
    expect(screen.getByTestId('step-connector-1')).toHaveAttribute('data-state', 'active');

    rerender(<StepIndicator currentStep={3} />);
    expect(screen.getByTestId('step-connector-1')).toHaveAttribute('data-state', 'active');
  });

  it('SI.7 — connector-2 data-state="inactive" until currentStep=3', () => {
    const { rerender } = render(<StepIndicator currentStep={1} />);
    expect(screen.getByTestId('step-connector-2')).toHaveAttribute('data-state', 'inactive');

    rerender(<StepIndicator currentStep={2} />);
    expect(screen.getByTestId('step-connector-2')).toHaveAttribute('data-state', 'inactive');

    rerender(<StepIndicator currentStep={3} />);
    expect(screen.getByTestId('step-connector-2')).toHaveAttribute('data-state', 'active');
  });
});
