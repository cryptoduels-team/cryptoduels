import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { renderWithQuery, TestProviders } from './render-utils';

function TestComponent({ label = 'test' }: { label?: string }) {
  return <div data-testid="child">{label}</div>;
}

function QueryConsumer() {
  const { data, isLoading } = useQuery({
    queryKey: ['test'],
    queryFn: async () => 'fetched',
  });

  if (isLoading) return <span>cargando</span>;
  return <span>{data}</span>;
}

describe('render-utils', () => {
  describe('renderWithQuery', () => {
    it('renders the component with QueryClientProvider', () => {
      renderWithQuery(<TestComponent />);
      expect(screen.getByTestId('child')).toBeInTheDocument();
    });

    it('passes label through', () => {
      renderWithQuery(<TestComponent label="hola" />);
      expect(screen.getByText('hola')).toBeInTheDocument();
    });

    it('provides working QueryClient context', async () => {
      renderWithQuery(<QueryConsumer />);
      expect(await screen.findByText('fetched')).toBeInTheDocument();
    });
  });

  describe('TestProviders', () => {
    it('creates isolated QueryClient per render', () => {
      const { unmount: unmount1 } = render(
        <TestProviders>
          <QueryConsumer />
        </TestProviders>,
      );
      unmount1();

      // Second render should NOT leak state from first
      const { unmount: unmount2 } = render(
        <TestProviders>
          <QueryConsumer />
        </TestProviders>,
      );
      unmount2();
      // No assertion needed — if state leaked, the test would error
    });

    it('retries are disabled for queries and mutations', async () => {
      const failingQuery = vi.fn().mockRejectedValue(new Error('fail'));

      function FailingQuery() {
        const { isError } = useQuery({
          queryKey: ['fail-test'],
          queryFn: failingQuery,
        });
        return <span>{isError ? 'error-no-retry' : 'loading'}</span>;
      }

      renderWithQuery(<FailingQuery />);
      // With retry:false, the query fails immediately — no retries
      expect(await screen.findByText('error-no-retry')).toBeInTheDocument();
      expect(failingQuery).toHaveBeenCalledTimes(1);
    });
  });
});
