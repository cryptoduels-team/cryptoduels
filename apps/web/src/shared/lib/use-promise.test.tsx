import { describe, it, expect } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { Suspense } from 'react';
import { usePromise } from './use-promise.js';

describe('usePromise', () => {
  it('returns resolved value from promise', async () => {
    const promise = Promise.resolve('test-value');

    function TestComponent() {
      const result = usePromise(promise);
      return <div>{result}</div>;
    }

    await act(async () => {
      render(
        <Suspense fallback={<div>loading</div>}>
          <TestComponent />
        </Suspense>,
      );
    });

    expect(await screen.findByText('test-value')).toBeInTheDocument();
  });

  it('suspends while promise is pending', () => {
    const promise = new Promise<string>(() => {});

    function TestComponent() {
      const result = usePromise(promise);
      return <div>{result}</div>;
    }

    render(
      <Suspense fallback={<div>loading</div>}>
        <TestComponent />
      </Suspense>,
    );

    expect(screen.getByText('loading')).toBeInTheDocument();
  });

  it('works with complex object types', async () => {
    interface DuelData {
      id: string;
      status: string;
      amount: string;
    }
    const duel: DuelData = { id: 'duel-1', status: 'active', amount: '1000000' };
    const promise = Promise.resolve(duel);

    function TestComponent() {
      const result = usePromise(promise);
      return <div>{result.id}</div>;
    }

    await act(async () => {
      render(
        <Suspense fallback={<div>loading</div>}>
          <TestComponent />
        </Suspense>,
      );
    });

    expect(await screen.findByText('duel-1')).toBeInTheDocument();
  });

  it('works with number types', async () => {
    const promise = Promise.resolve(42);

    function TestComponent() {
      const result = usePromise(promise);
      return <div>{result}</div>;
    }

    await act(async () => {
      render(
        <Suspense fallback={<div>loading</div>}>
          <TestComponent />
        </Suspense>,
      );
    });

    expect(await screen.findByText('42')).toBeInTheDocument();
  });
});
