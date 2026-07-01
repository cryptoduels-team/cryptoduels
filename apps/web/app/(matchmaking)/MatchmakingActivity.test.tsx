import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MatchmakingActivity } from './MatchmakingActivity';

describe('MatchmakingActivity', () => {
  it('renders children when active', () => {
    render(
      <MatchmakingActivity active={true}>
        <div data-testid="match-content">Matchmaking</div>
      </MatchmakingActivity>,
    );
    expect(screen.getByTestId('match-content')).toBeInTheDocument();
  });

  it('renders children when inactive (Activity hides but preserves)', () => {
    render(
      <MatchmakingActivity active={false}>
        <div data-testid="match-content">Matchmaking</div>
      </MatchmakingActivity>,
    );
    // Activity mode="hidden" preserves DOM — children still in tree
    expect(screen.getByTestId('match-content')).toBeInTheDocument();
  });
});
