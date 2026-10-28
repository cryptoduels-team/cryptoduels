/**
 * DuelTimeline — the verifiable-steps panel from the master design (frame 04).
 *
 * The rules this pins, in risk order:
 *   1. The panel lists the steps and says which are done, active and pending.
 *   2. A step shows exactly the detail it was given — the component never
 *      invents a hash, an amount or a block. An invented transaction hash
 *      would look verifiable and be a lie.
 *   3. The steps are an ordered list: assistive tech announces the count and
 *      the position, which is the point of a timeline.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DuelTimeline } from './DuelTimeline';

const steps = [
  { label: 'Duelo creado en Ronin', detail: 'tx 0x7f3a…a91c', state: 'done' as const },
  { label: 'Bote bloqueado en escrow', detail: '10,00 USDC · 2 jugadores', state: 'done' as const },
  { label: 'Aleatoriedad solicitada', detail: 'VRF request 0x91af…02bd', state: 'done' as const },
  {
    label: 'Esperando callback',
    detail: '≈ 6 s · confirmación de bloque',
    state: 'active' as const,
  },
];

describe('DuelTimeline', () => {
  it('DT.1 — renders every step with its label and detail', () => {
    render(<DuelTimeline steps={steps} />);

    expect(screen.getByText('Duelo creado en Ronin')).toBeInTheDocument();
    expect(screen.getByText('tx 0x7f3a…a91c')).toBeInTheDocument();
    expect(screen.getByText('Bote bloqueado en escrow')).toBeInTheDocument();
    expect(screen.getByText('10,00 USDC · 2 jugadores')).toBeInTheDocument();
    expect(screen.getByText('Esperando callback')).toBeInTheDocument();
  });

  it('DT.2 — is an ordered list of the steps', () => {
    render(<DuelTimeline steps={steps} />);

    const list = screen.getByRole('list');
    expect(list).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(4);
  });

  it('DT.3 — shows the security note the design specifies', () => {
    render(<DuelTimeline steps={steps} />);

    expect(
      screen.getByText('El WebSocket avisa antes, pero la verdad está en el contrato.'),
    ).toBeInTheDocument();
  });

  it('DT.4 — never invents a detail: what it is given is what it shows', () => {
    render(
      <DuelTimeline
        steps={[{ label: 'Duelo creado en Ronin', detail: 'tx 0xabc…123', state: 'done' }]}
      />,
    );

    expect(screen.getByText('tx 0xabc…123')).toBeInTheDocument();
    // The template of the design mentions a hash; a step without one must not
    // inherit a placeholder.
    expect(screen.queryByText(/0x0000|pending hash|—/i)).toBeNull();
  });

  it('DT.5 — renders an empty list without crashing', () => {
    render(<DuelTimeline steps={[]} />);

    expect(screen.getByText('Pasos verificables')).toBeInTheDocument();
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
  });
});
