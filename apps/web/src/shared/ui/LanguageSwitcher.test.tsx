/**
 * LanguageSwitcher tests — radio-group toggle between ES/EN. Local-only state
 * (real i18n integration deferred). Covers:
 *   - role=radiogroup with aria-label
 *   - 2 radio buttons (ES default selected, EN not)
 *   - clicking EN swaps aria-checked
 *   - clicking back to ES re-selects ES
 */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { LanguageSwitcher } from '@/shared/ui/LanguageSwitcher';

describe('LanguageSwitcher', () => {
  it('LS.1 — renders radiogroup with aria-label "Idioma" + 2 radios', () => {
    render(<LanguageSwitcher />);
    expect(screen.getByRole('radiogroup', { name: 'Idioma' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Español' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'English' })).toBeInTheDocument();
  });

  it('LS.2 — default: ES is aria-checked, EN is not', () => {
    render(<LanguageSwitcher />);
    expect(screen.getByRole('radio', { name: 'Español' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: 'English' })).toHaveAttribute('aria-checked', 'false');
  });

  it('LS.3 — click EN: aria-checked flips to EN, ES becomes unchecked', async () => {
    render(<LanguageSwitcher />);
    await userEvent.click(screen.getByRole('radio', { name: 'English' }));
    expect(screen.getByRole('radio', { name: 'English' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: 'Español' })).toHaveAttribute('aria-checked', 'false');
  });

  it('LS.4 — click EN then ES: returns to ES selected', async () => {
    render(<LanguageSwitcher />);
    await userEvent.click(screen.getByRole('radio', { name: 'English' }));
    await userEvent.click(screen.getByRole('radio', { name: 'Español' }));
    expect(screen.getByRole('radio', { name: 'Español' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: 'English' })).toHaveAttribute('aria-checked', 'false');
  });
});
